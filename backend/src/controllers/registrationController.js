const User = require('../models/user');
const Registration = require('../models/registration');
const Payment = require('../models/payment');
const sessions = require('../config/session');
const {
    InputError,
    selectSessions,
    validateUser,
    validateRegistration,
    validatePayment
} = require('../utils/validator');

// Each request below accepts only the keys needed by that action.
function checkBody(body, fields){
    if(!body || typeof body !== 'object' || Array.isArray(body)){
        throw new InputError('body', 'Send a JSON object.');
    }

    for(const key of Object.keys(body)){
        if(!fields.includes(key)){
            throw new InputError(key, 'Unexpected field.');
        }
    }
}

function sendError(error, res, next){
    if(error instanceof InputError){
        return res.status(400).json({
            field: error.field,
            message: error.message
        });
    }

    if(error.code === 11000){
        return res.status(409).json({
            message: 'A matching record already exists. Check your registration.'
        });
    }

    // A standalone MongoDB server does not support multi-document transactions.
    if(error.code === 20 && /transaction numbers/i.test(error.message)){
        return res.status(503).json({
            message: 'Registration storage requires MongoDB transaction support.'
        });
    }

    // The application's error middleware handles unexpected failures.
    return next(error);
}

// Step 5. Serve the same schedule used during validation.
function getSessions(req, res){
    return res.json({sessions});
}

// Steps 2 to 7. No login details, uploads or database writes are needed here.
// Example body: {delegateType:'INDIAN', registrationCategory:'MEMBER',
//     guestCount:0, sessionCodes:['W1','M1'], paymentMode:'CARD'}
function previewFees(req, res, next){
    try{
        checkBody(req.body, [
            'delegateType','registrationCategory','guestCount','sessionCodes','paymentMode'
        ]);

        const {
            delegateType,
            registrationCategory,
            guestCount = 0,
            sessionCodes,
            paymentMode
        } = req.body;

        if(!['INDIAN','FOREIGN'].includes(delegateType)){
            throw new InputError('delegateType', 'Select a delegate type in Step 2.');
        }

        // Currency alone does not select a fee category.
        if(registrationCategory == null || registrationCategory === ''){
            return res.json({feeSummary:null});
        }

        const categories = delegateType === 'FOREIGN'
            ? ['FOREIGN']
            : ['MEMBER','PG','SENIOR'];

        if(!categories.includes(registrationCategory)){
            throw new InputError('registrationCategory', 'Check the Step 3 category.');
        }

        if(!Number.isInteger(guestCount) || guestCount < 0 || guestCount > 4){
            throw new InputError('guestCount', 'Enter a number from 0 to 4.');
        }

        if(paymentMode != null && !['','CARD','NEFT','QR'].includes(paymentMode)){
            throw new InputError('paymentMode', 'Check the payment mode.');
        }

        const selected = selectSessions(sessionCodes);
        const quote = new Registration({
            delegateType,
            registrationCategory,
            paymentMode,
            accompanyingPersons: Array.from({length:guestCount}, () => ({})),
            workshops: selected.filter(item => item.code.startsWith('W')),
            masterclasses: selected.filter(item => item.code.startsWith('M'))
        });

        // Use the model's rates and rounding, in paise or cents.
        quote.applyPricing();
        return res.json({
            registrationSlab: quote.registrationSlab,
            feeSummary: quote.feeSummary
        });
    }catch(error){
        return sendError(error, res, next);
    }
}

// Final submission. Body = {user:{email,password}, registration:{...}, payment:{...}}.
// Upload middleware must set req.documents to server-issued file keys.
// Never set req.documents from form text or JSON supplied by the client.
async function submitRegistration(req, res, next){
    try{
        checkBody(req.body, ['user','registration','payment']);
        const {user: login, registration: form, payment: details} = req.body;

        if(!req.documents?.photo || !req.documents?.idProof){
            throw new InputError('documents', 'Upload a photo and ID proof.');
        }

        // validateUser performs password hashing once. Nothing has been saved yet.
        const user = await validateUser(login);
        const registration = await validateRegistration(form, {
            userId: user._id,
            documents: req.documents
        });

        const fees = registration.feeSummary;
        if(fees.status !== 'PRICED'){
            return res.status(409).json({
                message: 'This fee needs review before submission.',
                feeSummary: fees
            });
        }

        let payment = null;
        if(fees.totalAmountPayable > 0){
            if(!registration.paymentMode){
                throw new InputError('paymentMode', 'Select a payment mode in Step 7.');
            }

            // The card attempt needs only the selected mode. QR and NEFT
            // also require transactionId, transactionDate and bankName.
            if(details != null){
                checkBody(details, ['mode','transactionId','transactionDate','bankName']);
            }

            payment = await validatePayment(registration, {
                mode: registration.paymentMode,
                ...details
            });
        }else if(details != null){
            throw new InputError('payment', 'Omit payment for a free registration.');
        }

        // A failed write rolls back the user, registration and payment together.
        // Save in order so the existing model hooks can read the earlier records.
        const session = await Registration.db.startSession();
        try{
            await session.withTransaction(async () => {
                // On a transaction retry, start with fresh unsaved copies.
                // The IDs and the already-hashed password stay the same.
                const account = new User({
                    _id: user._id,
                    email: user.email,
                    passwordHash: user.passwordHash
                });
                await account.save({session});
                await new Registration(registration.toObject()).save({session});
                if(payment){
                    await new Payment(payment.toObject()).save({session});
                }
            });
        }finally{
            await session.endSession();
        }

        // Submission alone cannot verify a payment or approve uploaded proof.
        return res.status(201).json({
            registrationNumber: registration.registrationNumber,
            registrationStatus: registration.registrationStatus,
            feeSummary: registration.feeSummary,
            payment: payment ? {
                mode: payment.mode,
                status: payment.status,
                amount: payment.amount,
                currency: payment.currency
            } : null
        });
    }catch(error){
        return sendError(error, res, next);
    }
}

module.exports = {getSessions, previewFees, submitRegistration};