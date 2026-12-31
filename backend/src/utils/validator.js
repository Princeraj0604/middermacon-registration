const User = require('../models/user');
const Registration = require('../models/registration');
const Payment = require('../models/payment');
const sessions = require('../config/session');

// These helpers validate input and return UNSAVED documents.
// Saving, file storage and payment verification belong to the controller.
class InputError extends Error {
    constructor(field, message){
        super(message);
        this.name = 'InputError';
        this.field = field;
        this.statusCode = 400;
    }
}

function checkObject(value, path, allowed){
    if(value === null || typeof value !== 'object' || Array.isArray(value) ||
       ![Object.prototype, null].includes(Object.getPrototypeOf(value))){
        throw new InputError(path, 'Expected an object.');
    }

    for(const key of Object.keys(value)){
        if(!allowed.includes(key)){
            throw new InputError(path + '.' + key, 'Unexpected field.');
        }
    }
}

// Copy only allowed properties. Do not let Mongoose turn objects or arrays into text.
function readFields(value, path, allowed){
    checkObject(value, path, allowed);
    const fields = {};

    for(const key of allowed){
        if(!Object.hasOwn(value, key)) continue;
        const item = value[key];

        if(key === 'age'){
            if(item === '' || item == null) continue;
            const age = typeof item === 'string' ? item.trim() : item;
            if(!Number.isSafeInteger(age) &&
               !(typeof age === 'string' && /^\d{1,3}$/.test(age))){
                throw new InputError(path + '.age', 'Enter a whole number for age.');
            }
            fields.age = Number(age);
        }else{
            if(typeof item !== 'string'){
                throw new InputError(path + '.' + key, 'Expected text.');
            }
            fields[key] = key === 'password' ? item : item.trim();
        }
    }
    return fields;
}

// Convert Mongoose errors to field names without echoing private input values.
async function checkDocument(doc){
    try{
        await doc.validate();
    }catch(error){
        if(error.name !== 'ValidationError') throw error;
        const field = Object.keys(error.errors)[0];
        const issue = error.errors[field];
        const message = issue.kind === 'required'
            ? 'This field is required.'
            : 'Check this field.';
        throw new InputError(field, message);
    }
    return doc;
}

async function validateUser(data){
    const {email, password} = readFields(data, 'user', ['email','password']);

    if(!email || email.length > 254 ||
       !/^[^\s@.]+(?:\.[^\s@.]+)*@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)){
        throw new InputError('email', 'Enter a valid email address.');
    }

    if(!password || password.trim().length < 8 || Buffer.byteLength(password) > 72){
        throw new InputError('password', 'Use at least 8 characters and at most 72 UTF-8 bytes.');
    }

    const user = await User.fromPassword(email, password);
    return checkDocument(user);
}

// Only session codes come from the browser. Use the event schedule for all details.
function selectSessions(codes = []){
    if(!Array.isArray(codes) || codes.length > sessions.length){
        throw new InputError('sessionCodes', 'Check the selected sessions.');
    }

    const selected = [];
    const seen = new Set();
    for(const [index, value] of codes.entries()){
        const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
        const session = sessions.find(item => item.code === code);

        if(!session || seen.has(code)){
            throw new InputError('sessionCodes.' + index, 'Unknown or duplicate session.');
        }
        seen.add(code);
        const date = '2026-09-' + session.day + 'T';
        selected.push({
            code,
            title: session.title,
            hall: session.hall,
            startsAt: new Date(date + session.start + ':00+05:30'),
            endsAt: new Date(date + session.end + ':00+05:30')
        });
    }
    return selected;
}

function readGuests(guests = []){
    if(!Array.isArray(guests) || guests.length > 4){
        throw new InputError('accompanyingPersons', 'Select up to four people.');
    }

    return guests.map((person, index) => readFields(
        person, 'accompanyingPersons.' + index,
        ['title','name','gender','age','relation']
    ));
}

// Pass {userId, documents} from the server, never from req.body.
// documents contains file keys from the upload handler, not raw file contents.
async function validateRegistration(data, context = {}){
    checkObject(data, 'registration', [
        'category','delegateType','registrationCategory','membership',
        'personal','address','accompanyingPersons','sessionCodes','paymentMode'
    ]);

    if(!context?.userId){
        throw new InputError('userId', 'A user is required.');
    }

    const choices = {};
    for(const key of ['category','delegateType','registrationCategory']){
        if(typeof data[key] !== 'string' || !data[key].trim()){
            throw new InputError(key, 'Select this option.');
        }
        choices[key] = data[key].trim();
    }
    if(data.paymentMode != null){
        if(typeof data.paymentMode !== 'string'){
            throw new InputError('paymentMode', 'Select a payment mode.');
        }
        choices.paymentMode = data.paymentMode.trim();
    }

    const personal = readFields(data.personal, 'personal', [
        'title','firstName','lastName','contactEmail','badgeName','designation',
        'gender','dateOfBirth','age','institution','mobileNumber','telephoneNumber',
        'mealPreference','councilName','councilNumber'
    ]);

    if(personal.dateOfBirth){
        if(!/^(\d{4}-\d{2}-\d{2}|\d{2}-\d{2}-\d{4})$/.test(personal.dateOfBirth)){
            throw new InputError('personal.dateOfBirth', 'Use DD-MM-YYYY or YYYY-MM-DD.');
        }
        delete personal.age; // The registration model computes age from DOB.
    }

    const address = readFields(data.address, 'address', [
        'line','city','state','country','postalCode'
    ]);

    let membership;
    if(data.membership != null){
        const member = readFields(data.membership, 'membership', ['type','number']);
        if(choices.category !== 'FOREIGN'){
            if(member.type && member.type !== choices.category){
                throw new InputError('membership.type', 'Check the Step 1 category.');
            }
            membership = {type: choices.category, number: member.number};
        }
    }

    const documents = readFields(context.documents ?? {}, 'documents', [
        'photo','idProof','hodLetter','ageProof'
    ]);
    const selected = selectSessions(data.sessionCodes);

    const registration = new Registration({
        userId: context.userId,
        ...choices,
        membership,
        personal,
        address,
        documents,
        accompanyingPersons: readGuests(data.accompanyingPersons),
        workshops: selected.filter(item => item.code.startsWith('W')),
        masterclasses: selected.filter(item => item.code.startsWith('M'))
    });

    // Runs the model's pre-validation hook for age, documents and server pricing.
    // A preview may have no payment mode. Only a PRICED quote can be paid.
    return checkDocument(registration);
}

// Supply the current user's registration loaded on the server.
async function validatePayment(registration, data){
    const details = readFields(data, 'payment', [
        'mode','transactionId','transactionDate','bankName'
    ]);
    if(details.mode === 'CARD' && Object.keys(details).length !== 1){
        throw new InputError('payment', 'Submit only the mode for a card payment.');
    }
    if(!details.mode || details.mode !== registration?.paymentMode){
        throw new InputError('mode', 'Select the payment mode used for registration.');
    }

    let payment;
    try{
        payment = Payment.forRegistration(registration, details);
    }catch(error){
        if(error.constructor !== Error) throw error;
        throw new InputError('payment', error.message);
    }

    return checkDocument(payment);
}

module.exports = {
    InputError,
    validateUser,
    validateRegistration,
    validatePayment,
    selectSessions
};