const mongoose = require('mongoose');
const {Schema} = mongoose;
const Registration = require('./registration');

function isBankTransfer(){
    return this.mode === 'QR' || this.mode === 'NEFT';
}

function isSettled(){
    return this.status === 'VERIFIED' || this.status === 'REFUNDED';
}

function needsTransaction(){
    return isBankTransfer.call(this) ||
        (this.mode === 'CARD' && isSettled.call(this));
}

// Accept DD-MM-YYYY from the form and YYYY-MM-DD from the API.
function parsePaymentDate(value){
    if(value == null || value instanceof Date) return value;

    if(typeof value !== 'string'){
        throw new Error('Invalid transaction date.');
    }

    const date = value.trim().replace(
        /^(\d{2})-(\d{2})-(\d{4})$/,
        '$3-$2-$1'
    );

    const day = date.slice(0,10);
    const parsed = new Date(day);

    if(!/^\d{4}-\d{2}-\d{2}(T|$)/.test(date) ||
       Number.isNaN(parsed.getTime()) ||
       parsed.toISOString().slice(0,10) !== day){

        throw new Error('Invalid transaction date.');
    }

    return date.length === 10
        ? new Date(day + 'T00:00:00+05:30')
        : new Date(date);
}

const paymentSchema = new Schema({

    // Registration Details
    registrationId:{
        type: Schema.Types.ObjectId,
        ref: 'registration',
        required: true,
        immutable: true
    },

    // Mode of Payment
    mode:{
        type: String,
        enum: ['QR','NEFT','CARD','CASH'],
        required: true,
        immutable: true
    },

    // Payment Amount
    amount:{
        type: Number,
        required: true,
        min: 1,
        validate: Number.isSafeInteger,
        immutable: true
    },

    currency:{
        type: String,
        enum: ['INR','USD'],
        required: true,
        immutable: true
    },

    // Transaction Details
    transactionId:{
        type: String,
        trim: true,
        minLength: 1,
        maxLength: 120,
        required: needsTransaction
    },

    transactionDate:{
        type: Date,
        set: parsePaymentDate,
        required: needsTransaction
    },

    bankName:{
        type: String,
        trim: true,
        minLength: 1,
        maxLength: 150,
        required: isBankTransfer
    },

    // Payment Status
    status:{
        type: String,
        enum: ['PENDING','VERIFIED','FAILED','REFUNDED'],
        default: 'PENDING',
        required: true
    },

    verifiedAt:{
        type: Date,
        required: isSettled
    }

},{
    collection: 'payments',
    timestamps: true,
    strict: 'throw',
    optimisticConcurrency: true
});


// Compound Indexing
paymentSchema.index({registrationId:1, createdAt:-1},{
    name: 'attempt_history'
});


// One verified payment per registration
paymentSchema.index({registrationId:1},{
    name: 'one_verified_payment',
    unique: true,
    partialFilterExpression:{
        status: 'VERIFIED'
    }
});


// Prevent duplicate settled transaction references
paymentSchema.index({mode:1, transactionId:1},{
    name: 'unique_settled_reference',
    unique: true,
    partialFilterExpression:{
        transactionId: {$exists:true},
        status: {$in:['VERIFIED','REFUNDED']}
    }
});


// Check Registration Fees
function getFees(registration){

    if(!registration ||
       registration.registrationStatus !== 'PENDING'){

        throw new Error('A pending registration is required.');
    }

    const fees = registration.feeSummary;

    if(fees?.status !== 'PRICED'){
        throw new Error(
            'Confirm the registration price before payment.'
        );
    }

    if(fees.grandTotal === 0){
        throw new Error(
            'No payment is required for a zero total.'
        );
    }

    if(!Number.isSafeInteger(fees.grandTotal) ||
       fees.grandTotal < 0){

        throw new Error('Invalid registration total.');
    }

    return fees;
}


// Create Payment
paymentSchema.statics.forRegistration = function(
    registration,
    details = {}
){
    const fees = getFees(registration);

    return new this({
        registrationId: registration._id,
        mode: details.mode,
        amount: fees.grandTotal,
        currency: fees.currency,
        transactionId: details.transactionId,
        transactionDate: details.transactionDate,
        bankName: details.bankName
    });
};


// Payment Validation
paymentSchema.pre('validate', function(){

    const now = new Date();

    if(this.transactionDate > now){
        this.invalidate(
            'transactionDate',
            'Transaction date cannot be in the future.'
        );
    }

    if(!isSettled.call(this) &&
       this.verifiedAt !== undefined){

        this.invalidate(
            'verifiedAt',
            'This payment has not been verified.'
        );
    }

    if(this.verifiedAt &&
       (this.verifiedAt > now ||
        this.verifiedAt < this.transactionDate)){

        this.invalidate(
            'verifiedAt',
            'Invalid verification date.'
        );
    }
});


// Payment Status Management
const transitions = {
    PENDING: ['PENDING','VERIFIED','FAILED'],
    VERIFIED: ['REFUNDED'],
    FAILED: [],
    REFUNDED: []
};


// Check Payment Before Saving
paymentSchema.pre('save', async function(){

    const session = this.$session();

    if(this.isNew){

        if(this.status !== 'PENDING'){
            throw new Error(
                'New payment attempts must start as PENDING.'
            );
        }

    }else{

        const previous = await this.constructor
            .findById(this._id)
            .select('status')
            .session(session)
            .lean();

        if(!previous ||
           !transitions[previous.status]?.includes(this.status)){

            throw new Error(
                'Invalid payment status transition.'
            );
        }

        const fields = [
            'transactionId',
            'transactionDate',
            'bankName',
            'verifiedAt'
        ];

        if(previous.status === 'VERIFIED' &&
           this.isModified(fields)){

            throw new Error(
                'Keep the original transaction details.'
            );
        }
    }

    if(this.status === 'FAILED' ||
       this.status === 'REFUNDED'){
        return;
    }

    const registration = await Registration
        .findById(this.registrationId)
        .select('registrationStatus feeSummary')
        .session(session)
        .lean();

    const fees = getFees(registration);

    if(this.amount !== fees.grandTotal ||
       this.currency !== fees.currency){

        throw new Error(
            'The payment must match the stored total and currency.'
        );
    }
});


const Payment = mongoose.model('payment',paymentSchema);

module.exports = Payment;