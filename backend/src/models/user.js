const mongoose = require('mongoose');
const {Schema} = mongoose;
const bcrypt = require('bcrypt');

const userSchema = new Schema({
    email:{
        type: String,
        required: true,
        trim: true,
        lowercase: true,
        maxLength: 254,
        match: /^[^\s@]+@[^\s@]+\.[^\s@.]+$/
    },
    passwordHash:{
        type: String,
        required: true,
        select: false,
        match: /^\$2[ab]\$(?:0[4-9]|[12]\d|3[01])\$[./A-Za-z0-9]{53}$/
    }
},{
    timestamps: true,
    strict: 'throw'
});

userSchema.index({email:1}, {
    unique:true,
    name:'unique_login_email'
});

function hidePassword(doc, data){
    delete data.passwordHash;
    return data;
}

userSchema.set('toJSON', {transform: hidePassword});
userSchema.set('toObject', {transform: hidePassword});

userSchema.methods.setPassword = async function(password){
    if(
        typeof password !== 'string' ||
        password.trim().length < 8 ||
        Buffer.byteLength(password) > 72
    ){
        throw new Error('Use at least 8 characters and at most 72 UTF-8 bytes.');
    }

    this.passwordHash = await bcrypt.hash(password, 12);
};

userSchema.statics.fromPassword = async function(email, password){
    const user = new this({email});
    await user.setPassword(password);
    return user;
};

userSchema.methods.checkPassword = async function(password){
    if(!this.passwordHash){
        throw new Error('Select +passwordHash before checking a password.');
    }

    if(typeof password !== 'string' || Buffer.byteLength(password) > 72){
        return false;
    }

    return bcrypt.compare(password, this.passwordHash);
};

userSchema.statics.authenticate = async function(email, password){
    if(typeof email !== 'string' || typeof password !== 'string'){
        return null;
    }

    const user = await this.findOne({
        email:email.trim().toLowerCase()
    }).select('+passwordHash');

    if(!user || !await user.checkPassword(password)){
        return null;
    }

    return {
        _id:user._id,
        email:user.email
    };
};

const User = mongoose.model('user',userSchema);

module.exports = User;