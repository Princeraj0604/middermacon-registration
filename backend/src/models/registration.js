const mongoose = require('mongoose');
const {Schema} = mongoose;
const Registration = require('./registration');
const {randomUUID} = require('node:crypto');
const User = require('./user');

// Membership Schema
const membershipSchema = new Schema({
    type:{
        type: String,
        enum: ['LM','PLM','ALM'],
        required: true
    },
    number:{
        type: String,
        required: true,
        trim: true,
        maxLength: 60
    }
},{
    _id:false,
    strict:'throw'
});

// Registration Schema
const registrationSchema = new Schema({

    // Registration Details
    userId:{
        type: Schema.Types.ObjectId,
        ref: 'user',
        required: true,
        immutable: true
    },
    registrationNumber:{
        type: String,
        trim: true,
        required: true,
        maxLength: 60,
        immutable: true,
        default: function(){
            return 'MD26-' + randomUUID()
            .replaceAll('-','')
            .slice(0,16)
            .toUpperCase();
        }
    },
    registrationStatus:{
        type: String,
        enum: ['PENDING','CONFIRMED','CANCELLED'],
        default: 'PENDING',
        required: true
    },
    createdAt:{
        type: Date,
        default: Date.now,
        required: true,
        immutable: true
    },
    delegateType:{
        type: String,
        enum: ['INDIAN','FOREIGN'],
        required: true
    },
    registrationCategory:{
        type: String,
        enum: ['MEMBER','PG','SENIOR','FOREIGN'],
        required: true
    },
    registrationSlab:{
        type: String,
        enum: ['EARLY_BIRD','REGULAR','LATE','ON_SPOT'],
        required: true,
        immutable: true,
        default: function(){
            return slabFor(this.createdAt || new Date());
        }
    },
    membership:{
        type: membershipSchema,
        required: function(){
            return this.delegateType === 'INDIAN';
        }
    },

    // Personal Details
    personal:{
        title:{
            type: String,
            required: true,
            trim: true,
            maxLength: 25
        },
        firstName:{
            type: String,
            required: true,
            trim: true,
            maxLength: 80
        },
        lastName:{
            type: String,
            required: true,
            trim: true,
            maxLength: 80
        },
        contactEmail:{
            type: String,
            required: true,
            trim: true,
            lowercase: true,
            maxLength: 254,
            match: /^[^\s@]+@[^\s@]+\.[^\s@.]+$/
        },
        badgeName:{
            type: String,
            required: true,
            trim: true,
            maxLength: 150
        },
        designation:{
            type: String,
            trim: true,
            minLength: 1,
            maxLength: 140
        },
        gender:{
            type: String,
            required: true,
            trim: true,
            maxLength: 40
        },
        dateOfBirth:{
            type: Date
        },
        age:{
            type: Number,
            required: true,
            min: 1,
            max: 130,
            validate: Number.isInteger
        },
        institution:{
            type: String,
            required: true,
            trim: true,
            maxLength: 200
        },
        mobileNumber:{
            type: String,
            required: true,
            trim: true,
            match: /^\+?\d{7,15}$/,
            set: function(value){
                return typeof value === 'string'
                    ? value.replace(/[ ()-]/g,'')
                    : value;
            }
        },
        telephoneNumber:{
            type: String,
            trim: true,
            minLength: 1,
            maxLength: 30
        },
        mealPreference:{
            type: String,
            required: true,
            trim: true,
            maxLength: 50
        },
        councilName:{
            type: String,
            required: true,
            trim: true,
            maxLength: 180
        },
        councilNumber:{
            type: String,
            required: true,
            trim: true,
            maxLength: 70
        }
    },

    // Address Details
    address:{
        line:{
            type: String,
            required: true,
            trim: true,
            maxLength: 350
        },
        city:{
            type: String,
            required: true,
            trim: true,
            maxLength: 110
        },
        state:{
            type: String,
            required: true,
            trim: true,
            maxLength: 110
        },
        country:{
            type: String,
            required: true,
            trim: true,
            maxLength: 90
        },
        postalCode:{
            type: String,
            required: true,
            trim: true,
            maxLength: 20
        }
    },

    // Document Details
    documents:{
        photo:{
            type: String,
            required: true,
            trim: true,
            maxLength: 300
        },
        idProof:{
            type: String,
            required: true,
            trim: true,
            maxLength: 300
        },
        hodLetter:{
            type: String,
            trim: true,
            minLength: 1,
            maxLength: 300,
            required: function(){
                return this.registrationCategory === 'PG';
            }
        },
        ageProof:{
            type: String,
            trim: true,
            minLength: 1,
            maxLength: 300,
            required: function(){
                return this.registrationCategory === 'SENIOR';
            }
        }
    },

    // Accompanying Person Details
    accompanyingPersons:[
        {
            _id: false,
            name:{
                type: String,
                required: true,
                trim: true,
                maxLength: 160
            },
            age:{
                type: Number,
                required: true,
                min: 0,
                max: 130,
                validate: Number.isInteger
            },
            title:{
                type: String,
                trim: true,
                minLength: 1,
                maxLength: 25
            },
            gender:{
                type: String,
                trim: true,
                minLength: 1,
                maxLength: 40
            },
            relation:{
                type: String,
                trim: true,
                minLength: 1,
                maxLength: 70
            },
            mealPreference:{
                type: String,
                trim: true,
                minLength: 1,
                maxLength: 50
            },
            fee:{
                type: Number,
                min: 0,
                validate: Number.isSafeInteger
            }
        }
    ],

    // Workshop Details
    workshops:[
        {
            _id: false,
            code:{
                type: String,
                required: true,
                trim: true,
                uppercase: true,
                maxLength: 16,
                match: /^W[1-9]\d*$/
            },
            title:{
                type: String,
                required: true,
                trim: true,
                maxLength: 200
            },
            hall:{
                type: String,
                required: true,
                trim: true,
                maxLength: 60
            },
            startsAt:{
                type: Date,
                required: true
            },
            endsAt:{
                type: Date,
                required: true
            },
            fee:{
                type: Number,
                min: 0,
                validate: Number.isSafeInteger
            }
        }
    ],

    // Masterclass Details
    masterclasses:[
        {
            _id: false,
            code:{
                type: String,
                required: true,
                trim: true,
                uppercase: true,
                maxLength: 16,
                match: /^M[1-9]\d*$/
            },
            title:{
                type: String,
                required: true,
                trim: true,
                maxLength: 200
            },
            hall:{
                type: String,
                required: true,
                trim: true,
                maxLength: 60
            },
            startsAt:{
                type: Date,
                required: true
            },
            endsAt:{
                type: Date,
                required: true
            },
            fee:{
                type: Number,
                min: 0,
                validate: Number.isSafeInteger
            }
        }
    ],

    // Registration Fee Details
    // Amounts are stored in paise or cents
    feeSummary:{
        status:{
            type: String,
            enum: ['REVIEW','PRICED'],
            default: 'REVIEW',
            required: true
        },
        currency:{
            type: String,
            enum: ['INR','USD'],
            required: true,
            default: function(){
                return this.delegateType === 'FOREIGN'
                    ? 'USD'
                    : 'INR';
            }
        },
        pricingVersion:{
            type: String,
            trim: true,
            minLength: 1,
            maxLength: 80
        },
        registrationFee:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        accompanyingFee:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        workshopFee:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        masterclassFee:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        subtotal:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        gstRateBps:{
            type: Number,
            min: 0,
            max: 10000,
            validate: Number.isInteger
        },
        gstAmount:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        bankCharge:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        grandTotal:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        }
    }
},{
    timestamps: true,
    strict: 'throw',
    optimisticConcurrency: true
});

// Indexing
registrationSchema.index(
    {userId:1},
    {unique:true, name:'one_registration_per_user'}
);

registrationSchema.index(
    {registrationNumber:1},
    {unique:true, name:'unique_registration_number'}
);

// Registration Slab
const indiaDate = new Intl.DateTimeFormat('sv-SE',{
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
});

function dayInIndia(date){
    return indiaDate.format(date);
}

function slabFor(date){
    const day = dayInIndia(date);

    if(day <= '2026-04-30'){
        return 'EARLY_BIRD';
    }

    if(day <= '2026-07-31'){
        return 'REGULAR';
    }

    if(day <= '2026-08-31'){
        return 'LATE';
    }

    return 'ON_SPOT';
}

// Fee Calculation
function validAmount(value){
    return Number.isSafeInteger(value) && value >= 0;
}

function sumFees(items){
    let total = 0;

    for(const item of items){
        if(!validAmount(item?.fee)){
            throw new Error('Confirm every fee before pricing.');
        }

        total += item.fee;
    }

    return total;
}

function calculateFees(registration, fees){
    const accompanyingFee = sumFees(
        registration.accompanyingPersons
    );

    const workshopFee = sumFees(
        registration.workshops
    );

    const masterclassFee = sumFees(
        registration.masterclasses
    );

    const subtotal =
        fees.registrationFee +
        accompanyingFee +
        workshopFee +
        masterclassFee;

    if(!validAmount(subtotal)){
        throw new Error('Invalid subtotal.');
    }

    // 1800 basis points = 18% GST
    const gstAmount = Number(
        (BigInt(subtotal) * BigInt(fees.gstRateBps) + 5000n)
        / 10000n
    );

    const grandTotal = subtotal + gstAmount + fees.bankCharge;

    if(!validAmount(grandTotal)){
        throw new Error('Invalid total.');
    }

    return {
        accompanyingFee,
        workshopFee,
        masterclassFee,
        subtotal,
        gstAmount,
        grandTotal
    };
}

function applyPricing({
    registrationFee,
    gstRateBps,
    bankCharge = 0,
    pricingVersion,
    currency
}){
    const expected = this.delegateType === 'FOREIGN'
        ? 'USD'
        : 'INR';

    if(
        currency !== expected ||
        !validAmount(registrationFee) ||
        !validAmount(gstRateBps) ||
        gstRateBps > 10000 ||
        !validAmount(bankCharge) ||
        typeof pricingVersion !== 'string' ||
        !pricingVersion.trim()
    ){
        throw new Error('Supply the approved price, currency, tax and version.');
    }

    const fees = {
        status:'PRICED',
        currency,
        registrationFee,
        gstRateBps,
        bankCharge,
        pricingVersion
    };

    const totals = calculateFees(this, fees);

    this.feeSummary = {
        ...fees,
        ...totals
    };

    return this.feeSummary;
}

// Age Calculation
const eventStart = '2026-09-11';
const eventEnd = '2026-09-13';

function ageAtEvent(birthDate){
    const dob = dayInIndia(birthDate);

    const years =
        Number(eventStart.slice(0,4)) -
        Number(dob.slice(0,4));

    return eventStart.slice(5) < dob.slice(5)
        ? years - 1
        : years;
}

// Fee Validation
function checkPricing(doc){
    const fees = doc.feeSummary;

    if(!fees){
        doc.invalidate(
            'feeSummary',
            'A fee summary is required.'
        );
        return;
    }

    const currency = doc.delegateType === 'FOREIGN'
        ? 'USD'
        : 'INR';

    if(fees.currency !== currency){
        doc.invalidate(
            'feeSummary.currency',
            'Check the delegate currency.'
        );
    }

    if(
        doc.registrationCategory === 'SENIOR' &&
        fees.registrationFee != null &&
        fees.registrationFee !== 0
    ){
        doc.invalidate(
            'feeSummary.registrationFee',
            'Senior registration is free.'
        );
    }

    if(fees.status !== 'PRICED'){
        if(fees.grandTotal !== undefined){
            doc.invalidate(
                'feeSummary.grandTotal',
                'Wait for the price review.'
            );
        }

        if(doc.registrationStatus === 'CONFIRMED'){
            doc.invalidate(
                'registrationStatus',
                'Confirm the price first.'
            );
        }

        return;
    }

    if(!fees.pricingVersion){
        doc.invalidate(
            'feeSummary.pricingVersion',
            'Supply the price list version.'
        );
    }

    for(const field of [
        'registrationFee',
        'gstRateBps',
        'bankCharge'
    ]){
        if(!validAmount(fees[field])){
            doc.invalidate(
                'feeSummary.' + field,
                'A whole, nonnegative value is required.'
            );
            return;
        }
    }

    for(const group of [
        'accompanyingPersons',
        'workshops',
        'masterclasses'
    ]){
        if(!doc[group]) return;

        for(const [index, item] of doc[group].entries()){
            if(!validAmount(item?.fee)){
                doc.invalidate(
                    group + '.' + index + '.fee',
                    'Enter the price, including zero for free items.'
                );
                return;
            }
        }
    }

    try{
        const totals = calculateFees(doc, fees);

        for(const [field, value] of Object.entries(totals)){
            if(fees[field] !== value){
                doc.invalidate(
                    'feeSummary.' + field,
                    'Recalculate the fee breakdown.'
                );
            }
        }
    }
    catch(error){
        doc.invalidate('feeSummary',error.message);
    }
}

// Workshop and Masterclass Validation
function checkSessions(doc){
    const selected = [];
    const codes = new Set();

    for(const group of ['workshops','masterclasses']){
        for(const [index, item] of (doc[group] || []).entries()){

            const path = group + '.' + index;

            if(!item) continue;

            if(codes.has(item.code)){
                doc.invalidate(
                    path + '.code',
                    'Duplicate session.'
                );
            }

            codes.add(item.code);

            if(!item.startsAt || !item.endsAt) continue;

            const start = dayInIndia(item.startsAt);
            const end = dayInIndia(item.endsAt);

            if(
                item.endsAt <= item.startsAt ||
                start < eventStart ||
                end > eventEnd ||
                start !== end
            ){
                doc.invalidate(
                    path + '.startsAt',
                    'Select a session during 11-13 September 2026.'
                );
            }

            for(const previous of selected){
                if(
                    item.startsAt < previous.endsAt &&
                    item.endsAt > previous.startsAt
                ){
                    doc.invalidate(
                        path + '.startsAt',
                        'Overlaps with ' + previous.code
                    );
                    break;
                }
            }

            selected.push(item);
        }
    }
}

// Registration Validation
function validateRegistration(){
    const foreign = this.delegateType === 'FOREIGN';

    if(foreign !== (this.registrationCategory === 'FOREIGN')){
        this.invalidate(
            'registrationCategory',
            'Check the delegate type and registration category.'
        );
    }

    if(
        this.createdAt &&
        this.registrationSlab !== slabFor(this.createdAt)
    ){
        this.invalidate(
            'registrationSlab',
            'Check the registration date in India.'
        );
    }

    if(
        this.personal?.dateOfBirth &&
        ageAtEvent(this.personal.dateOfBirth) !== this.personal.age
    ){
        this.invalidate(
            'personal.age',
            'Enter the age on 11 September 2026.'
        );
    }

    if(
        this.registrationCategory === 'SENIOR' &&
        !(this.personal?.age > 70)
    ){
        this.invalidate(
            'personal.age',
            'Age must exceed 70.'
        );
    }

    for(const group of [
        'accompanyingPersons',
        'workshops',
        'masterclasses'
    ]){
        if(!this[group] || this[group].some(item => !item)){
            this.invalidate(
                group,
                'Enter valid items or leave the list empty.'
            );
        }
    }

    checkSessions(this);
    checkPricing(this);
}

// Check User and Registration Status
async function checkRegistration(){
    const session = this.$session();

    if(this.isNew){

        if(this.registrationStatus !== 'PENDING'){
            throw new Error('Start registrations as PENDING.');
        }

        const user = await User.exists({
            _id:this.userId
        }).session(session);

        if(!user){
            throw new Error('The referenced user does not exist.');
        }
    }

    if(
        this.registrationStatus === 'CONFIRMED' &&
        this.feeSummary.grandTotal > 0
    ){
        const paid = await this.constructor.db
        .collection('payments')
        .findOne({
            registrationId: this._id,
            status: 'VERIFIED',
            amount: this.feeSummary.grandTotal,
            currency: this.feeSummary.currency
        },{
            projection:{_id:1},
            session
        });

        if(!paid){
            throw new Error('A matching verified payment is required.');
        }
    }
}

registrationSchema.statics.slabFor = slabFor;
registrationSchema.statics.ageAtEvent = ageAtEvent;

registrationSchema.methods.applyPricing = applyPricing;

registrationSchema.pre('validate',validateRegistration);
registrationSchema.pre('save',checkRegistration);

const Registration = mongoose.model(
    'registration',
    registrationSchema
);

module.exports = Registration;