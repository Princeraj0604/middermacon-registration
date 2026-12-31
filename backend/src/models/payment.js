const mongoose = require('mongoose');
const {Schema} = mongoose;
const Registration = require('./registration');

const paymentModes = ['QR','NEFT','CARD'];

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

// DD-MM-YYYY and YYYY-MM-DD refer to a calendar day in India.
// Preserve the instant for gateway timestamps with a time zone.
function parsePaymentDate(value){
    if(value == null) return value;

    if(value instanceof Date && Number.isFinite(value.getTime())){
        return value;
    }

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

    if(date.length === 10){
        return new Date(day + 'T00:00:00+05:30');
    }

    const time = date.slice(11);
    const validTime = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/;
    if(!validTime.test(time)){
        throw new Error('Invalid transaction time.');
    }

    const timestamp = new Date(/[Z+-]/.test(time) ? date : date + '+05:30');
    if(!Number.isFinite(timestamp.getTime())){
        throw new Error('Invalid transaction date.');
    }
    return timestamp;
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
        enum: paymentModes,
        required: true,
        immutable: true
    },

    // Same unit as feeSummary.totalAmountPayable, in paise or cents.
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

// Attempt history, including failed attempts.
paymentSchema.index({registrationId:1, createdAt:-1},{
    name: 'attempt_history'
});

// Only one verified payment per registration.
paymentSchema.index({registrationId:1},{
    name: 'one_verified_payment',
    unique: true,
    partialFilterExpression:{
        status: 'VERIFIED'
    }
});

// Retain the reference even after a refund.
paymentSchema.index({mode:1, transactionId:1},{
    name: 'unique_settled_reference',
    unique: true,
    partialFilterExpression:{
        transactionId: {$exists:true},
        status: {$in:['VERIFIED','REFUNDED']}
    }
});

// Use the amount calculated by the registration model for the selected mode.
function getFees(registration, mode){
    if(!registration || registration.registrationStatus !== 'PENDING'){
        throw new Error('A pending registration is required.');
    }

    const fees = registration.feeSummary;

    if(fees?.status !== 'PRICED'){
        throw new Error('Confirm the registration price before payment.');
    }

    if(fees.totalAmountPayable === 0){
        throw new Error('No payment is required for a zero total.');
    }

    if(!Number.isSafeInteger(fees.totalAmountPayable) ||
       fees.totalAmountPayable < 0){
        throw new Error('Invalid registration total.');
    }

    if(!paymentModes.includes(mode) || registration.paymentMode !== mode){
        throw new Error('Payment mode must match the selected registration mode.');
    }

    return fees;
}

// Create an unsaved PENDING attempt. Never take the price or status from the form.
paymentSchema.statics.forRegistration = function(registration, details = {}){
    const mode = details?.mode;
    const fees = getFees(registration, mode);

    const payment = new this({
        registrationId: registration._id,
        mode,
        amount: fees.totalAmountPayable,
        currency: fees.currency
    });

    // Card references must come from the trusted gateway verification flow.
    if(isBankTransfer.call(payment)){
        payment.transactionId = details.transactionId;
        payment.transactionDate = details.transactionDate;
        payment.bankName = details.bankName;
    }

    return payment;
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

    if(!isSettled.call(this) && this.verifiedAt !== undefined){
        this.invalidate('verifiedAt','This payment has not been verified.');
    }

    if(this.verifiedAt &&
       (this.verifiedAt > now || this.verifiedAt < this.transactionDate)){
        this.invalidate('verifiedAt','Invalid verification date.');
    }
});

// Payment Status Management
const transitions = {
    PENDING: ['PENDING','VERIFIED','FAILED'],
    VERIFIED: ['REFUNDED'],
    FAILED: [],
    REFUNDED: []
};

// Query and bulk writes skip the document save checks below.
paymentSchema.pre([
    'updateOne','updateMany','findOneAndUpdate',
    'replaceOne','findOneAndReplace','insertMany','bulkWrite'
], function(){
    throw new Error('Use payment.save() so the payment checks run.');
});

// Check Payment Before Saving
paymentSchema.pre('save', async function(options){
    const session = this.$session();

    if(options?.validateBeforeSave === false || options?.validateModifiedOnly){
        throw new Error('Full payment validation is required.');
    }

    if(this.isNew){
        if(this.status !== 'PENDING'){
            throw new Error('New payment attempts must start as PENDING.');
        }
    }else{
        const previous = await this.constructor
            .findById(this._id)
            .select('status')
            .session(session)
            .lean();

        if(!previous || !transitions[previous.status]?.includes(this.status)){
            throw new Error('Invalid payment status transition.');
        }

        const fields = [
            'transactionId',
            'transactionDate',
            'bankName',
            'verifiedAt'
        ];

        if(previous.status === 'VERIFIED' && this.isModified(fields)){
            throw new Error('Keep the original transaction details.');
        }
    }

    // A failed attempt can be closed or an existing payment refunded
    // even if the registration has since changed.
    if(this.status === 'FAILED' || this.status === 'REFUNDED'){
        return;
    }

    // Re-read the saved quote on creation and verification.
    const registration = await Registration
        .findById(this.registrationId)
        .select('registrationStatus paymentMode feeSummary')
        .session(session)
        .lean();

    const fees = getFees(registration, this.mode);

    if(this.amount !== fees.totalAmountPayable ||
       this.currency !== fees.currency){
        throw new Error('The payment must match the stored total and currency.');
    }
});

const Payment = mongoose.model('payment',paymentSchema);

module.exports = Payment;