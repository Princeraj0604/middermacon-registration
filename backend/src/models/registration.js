const mongoose = require('mongoose');
const {Schema} = mongoose;
const {randomUUID} = require('node:crypto');
const User = require('./user');

// Membership Schema
const membershipSchema = new Schema({
    type:{
        type: String,
        enum: ['LM','PLM'],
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

// Empty optional text inputs from the form are not stored.
function optionalText(value){
    if(typeof value === 'string'){
        return value.trim() || undefined;
    }
    return value;
}

function isIadvlCategory(){
    return this.category === 'LM' || this.category === 'PLM';
}

// Keep calendar dates unambiguous, including DD-MM-YYYY from the form.
function parseBirthDate(value){
    if(value == null || value === '') return undefined;
    if(value instanceof Date) return value;
    if(typeof value !== 'string') throw new Error('Invalid date of birth.');

    const input = value.trim().replace(/^(\d{2})-(\d{2})-(\d{4})$/, '$3-$2-$1');
    const day = input.slice(0,10);
    const date = new Date(day);

    if(!/^\d{4}-\d{2}-\d{2}(T|$)/.test(input) ||
        Number.isNaN(date.getTime()) || date.toISOString().slice(0,10) !== day){
        throw new Error('Invalid date of birth.');
    }

    return input.length === 10 ? date : new Date(input);
}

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
    // Steps 1, 2 and 3 are separate form selections.
    category:{
        type: String,
        enum: ['LM','PLM','FOREIGN'],
        required: true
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
        required: isIadvlCategory
    },

    // Personal Details
    personal:{
        title:{
            type: String,
            enum: ['Dr.','Prof.','Mr.','Mrs.','Ms.'],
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
            match: /^[^\s@.]+(?:\.[^\s@.]+)*@[^\s@.]+(?:\.[^\s@.]+)+$/
        },
        badgeName:{
            type: String,
            required: true,
            trim: true,
            maxLength: 150
        },
        designation:{
            type: String,
            set: optionalText,
            trim: true,
            minLength: 1,
            maxLength: 140
        },
        gender:{
            type: String,
            enum: ['Male','Female'],
            required: true,
            trim: true,
            maxLength: 40
        },
        dateOfBirth:{
            type: Date,
            set: parseBirthDate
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
            set: optionalText,
            trim: true,
            minLength: 1,
            maxLength: 30
        },
        mealPreference:{
            type: String,
            enum: ['Veg','Non-Veg'],
            required: true,
            trim: true,
            maxLength: 50
        },
        councilName:{
            type: String,
            required: isIadvlCategory,
            trim: true,
            maxLength: 180
        },
        councilNumber:{
            type: String,
            required: isIadvlCategory,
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
            set: optionalText,
            trim: true,
            minLength: 1,
            maxLength: 300,
            required: function(){
                return this.category === 'PLM';
            }
        },
        ageProof:{
            type: String,
            set: optionalText,
            trim: true,
            minLength: 1,
            maxLength: 300,
            required: function(){
                return this.registrationCategory === 'SENIOR';
            }
        }
    },

    // Step 4. The number of entries gives the selected guest count.
    accompanyingPersons:[
        {
            _id: false,
            title:{
                type: String,
                required: true,
                trim: true,
                maxLength: 25
            },
            name:{
                type: String,
                trim: true,
                set: optionalText,
                maxLength: 160
            },
            gender:{
                type: String,
                trim: true,
                set: optionalText,
                enum: ['Male','Female']
            },
            age:{
                type: Number,
                min: 0,
                max: 130,
                set: optionalText,
                validate: Number.isInteger
            },
            relation:{
                type: String,
                trim: true,
                set: optionalText,
                maxLength: 70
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
                match: /^W([1-9]|1[0-8])$/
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
                match: /^M[1-6]$/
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

    // Step 7. Recalculate the quote when the payment mode changes.
    paymentMode:{
        type: String,
        enum: ['CARD','NEFT','QR'],
        set: optionalText
    },

    // Step 6. Server-calculated fees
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
            required: true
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
        grandTotal:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        bankCharge:{
            type: Number,
            min: 0,
            validate: Number.isSafeInteger
        },
        totalAmountPayable:{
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

// Step 3 rates in whole rupees or dollars, ordered by registration slab.
const rates = {
    EARLY_BIRD: {MEMBER:6000, PG:5000, SENIOR:0, FOREIGN:250},
    REGULAR:    {MEMBER:10000, PG:8000, SENIOR:0, FOREIGN:300},
    LATE:       {MEMBER:15000, PG:10000, SENIOR:0, FOREIGN:350},
    ON_SPOT:    {MEMBER:18000, PG:15000, SENIOR:0, FOREIGN:500}
};

// Only these paid extras were confirmed in the form.
const indianOnSpot = {person: 15000 * 100, masterclass: 2500 * 100};

function rateAmount(amount, basisPoints){
    // Round once to the nearest paisa or cent.
    return Number((BigInt(amount) * BigInt(basisPoints) + 5000n) / 10000n);
}

function setItemFees(items, rate){
    for(const item of items){
        item.fee = rate;
    }
    if(!items.length) return 0;
    if(rate === undefined) return undefined;

    return items.length * rate;
}

// Ignore amounts supplied by the browser. Recalculate when selections change.
function applyPricing({paymentMode = this.paymentMode} = {}){
    this.paymentMode = paymentMode;
    const foreign = this.delegateType === 'FOREIGN';
    const fees = {
        status: 'REVIEW',
        currency: foreign ? 'USD' : 'INR',
        pricingVersion: 'MD26-2026'
    };

    const base = rates[this.registrationSlab]?.[this.registrationCategory];
    if(!Number.isSafeInteger(base) ||
        !['INDIAN','FOREIGN'].includes(this.delegateType) ||
        (this.paymentMode && !['QR','NEFT','CARD'].includes(this.paymentMode)) ||
        foreign !== (this.registrationCategory === 'FOREIGN')){
        this.feeSummary = fees;
        return this.feeSummary;
    }

    fees.registrationFee = base * 100;
    const onSpot = this.registrationSlab === 'ON_SPOT';
    const extras = !foreign && onSpot ? indianOnSpot : {};

    fees.accompanyingFee = setItemFees(this.accompanyingPersons, extras.person);
    fees.workshopFee = setItemFees(this.workshops, onSpot ? 0 : undefined);
    fees.masterclassFee = setItemFees(this.masterclasses, extras.masterclass);

    // Do not reuse rupee prices as dollar prices or carry over a previous total.
    const bankTransfer = this.paymentMode === 'QR' || this.paymentMode === 'NEFT';
    const unknownRate = fees.accompanyingFee === undefined ||
        fees.workshopFee === undefined || fees.masterclassFee === undefined;

    // Foreign transfer options still need confirmation from the organiser.
    if(unknownRate || (foreign && bankTransfer)){
        this.feeSummary = fees;
        return this.feeSummary;
    }

    fees.subtotal = fees.registrationFee + fees.accompanyingFee +
        fees.workshopFee + fees.masterclassFee;
    fees.gstRateBps = 1800;
    fees.gstAmount = rateAmount(fees.subtotal, fees.gstRateBps);
    fees.grandTotal = fees.subtotal + fees.gstAmount;

    // Before a payment mode is chosen, the page shows the card estimate.
    fees.bankCharge = bankTransfer ? 0 : rateAmount(fees.grandTotal, 250);
    fees.totalAmountPayable = fees.grandTotal + fees.bankCharge;
    fees.status = 'PRICED';

    this.feeSummary = fees;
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

// Step 1 controls membership, HOD letter and council details.
function checkPersonalDetails(doc){
    if(doc.category === 'FOREIGN'){
        doc.membership = undefined;
        doc.personal.councilName = undefined;
        doc.personal.councilNumber = undefined;
    }else if(doc.membership){
        // Keep membership.type for compatibility, using only Step 1 as its source.
        doc.membership.type = doc.category;
    }

    if(doc.category !== 'PLM') doc.documents.hodLetter = undefined;
    if(doc.registrationCategory !== 'SENIOR') doc.documents.ageProof = undefined;

    // Retain the event date used in the original schema for age calculations.
    const dob = doc.personal.dateOfBirth;
    if(dob){
        if(dayInIndia(dob) > dayInIndia(new Date())){
            doc.invalidate('personal.dateOfBirth','Birth date cannot be in the future.');
        }
        doc.personal.age = ageAtEvent(dob);
    }

    if(doc.registrationCategory === 'SENIOR' && !(doc.personal.age > 70)){
        doc.invalidate('personal.age','Age must exceed 70.');
    }
}

// Distinct workshops may share a time slot. The same code cannot be selected twice.
function checkSessions(doc){
    const codes = new Set();

    for(const group of ['workshops','masterclasses']){
        for(const [index,item] of doc[group].entries()){
            const path = group + '.' + index;

            if(codes.has(item.code)){
                doc.invalidate(path + '.code','Duplicate session.');
            }
            codes.add(item.code);

            if(!item.startsAt || !item.endsAt) continue;

            const day = group === 'workshops'
                ? eventStart
                : (['M1','M2','M3'].includes(item.code) ? '2026-09-12' : eventEnd);

            if(item.endsAt <= item.startsAt ||
                dayInIndia(item.startsAt) !== day ||
                dayInIndia(item.endsAt) !== day){
                doc.invalidate(path + '.startsAt','Check the event day and session times.');
            }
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

    checkPersonalDetails(this);

    for(const group of ['accompanyingPersons','workshops','masterclasses']){
        if(!Array.isArray(this[group]) || this[group].some(item => !item)){
            this.invalidate(group,'Enter valid items or leave the list empty.');
            return;
        }
    }

    if(this.accompanyingPersons.length > 4){
        this.invalidate('accompanyingPersons','Select up to four people.');
    }

    checkSessions(this);
    const fees = this.applyPricing();

    if(this.registrationStatus === 'CONFIRMED'){
        if(fees.status !== 'PRICED'){
            this.invalidate('registrationStatus','Confirm the price first.');
        }else if(fees.totalAmountPayable > 0 && !this.paymentMode){
            this.invalidate('paymentMode','Select the payment mode.');
        }
    }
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
        this.feeSummary.totalAmountPayable > 0
    ){
        const paid = await this.constructor.db
        .collection('payments')
        .findOne({
            registrationId: this._id,
            status: 'VERIFIED',
            mode: this.paymentMode,
            amount: this.feeSummary.totalAmountPayable,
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