// Run from the backend folder with node --test validation.test.js
// No server, database connection, real documents or payment gateway needed.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
    InputError, validateUser, validateRegistration, validatePayment, selectSessions
} = require('./src/utils/validator');

const context = {
    userId: '000000000000000000000001',
    documents: {photo:'sample/photo.jpg', idProof:'sample/proof.pdf'}
};

const personal = {
    title:'Dr.', firstName:'Aarav', lastName:'Test', badgeName:'Dr. Aarav Test',
    contactEmail:'TEST@example.org', gender:'Male', dateOfBirth:'15-03-1994',
    institution:'Example Institute', mobileNumber:'+91 90000 00000',
    mealPreference:'Veg', councilName:'Test Council', councilNumber:'RMC-TEST'
};

const form = {
    category:'LM', delegateType:'INDIAN', registrationCategory:'MEMBER',
    membership:{number:'LM-SAMPLE'}, personal,
    address:{
        line:'Sample Road', country:'India', city:'Jaipur',
        state:'Rajasthan', postalCode:'302017'
    }
};

const foreign = {
    ...form, category:'FOREIGN', delegateType:'FOREIGN',
    registrationCategory:'FOREIGN', paymentMode:'CARD'
};

const senior = {
    ...form, registrationCategory:'SENIOR',
    personal:{...personal, dateOfBirth:'1955-09-11'}
};

const seniorContext = {
    ...context, documents:{...context.documents, ageProof:'sample/age.pdf'}
};

const guests = [35,22,5].map(age => ({title:'Mr.', age}));
const sessions = ['W7','W8','W9','M1','M2','M4','M5'];
const transfer = {
    mode:'QR', transactionId:'TEST-REF-123',
    transactionDate:'04-07-2026', bankName:'Sample Bank'
};

function rejectField(promise, field){
    return assert.rejects(promise, error => {
        assert.ok(error instanceof InputError);
        assert.equal(error.statusCode, 400);
        assert.equal(error.field, field);
        return true;
    });
}

test('User email is normalized and password is hashed once', async()=>{
    const user = await validateUser({email:' DEMO@example.org ', password:'Test-Pass-123'});
    assert.equal(user.email,'demo@example.org');
    assert.ok(await user.checkPassword('Test-Pass-123'));
    assert.equal(user.toJSON().passwordHash,undefined);
    assert.equal(user.isNew,true);
});

test('Reject invalid email, short passwords and passwords over 72 bytes', async()=>{
    const email = 'demo@example.org';
    await rejectField(validateUser({email:'a..b@example.org',password:'Valid-1234'}),'email');
    await rejectField(validateUser({email,password:'short'}),'password');
    await rejectField(validateUser({email,password:'🙂'.repeat(19)}),'password');
});

test('DOB sets age on 11 September 2026 and mobile is normalized', async()=>{
    const r = await validateRegistration({...form,personal:{...personal,age:78}}, context);
    assert.equal(r.personal.age,32);
    assert.equal(r.personal.mobileNumber,'+919000000000');
    assert.equal(r.membership.type,'LM');
    assert.equal(r.registrationStatus,'PENDING');
});

test('Manual age works without DOB and invalid calendar dates fail', async()=>{
    const r = await validateRegistration({
        ...form,personal:{...personal,dateOfBirth:'',age:'32'}
    },context);
    assert.equal(r.personal.age,32);
    await rejectField(validateRegistration({
        ...form,personal:{...personal,dateOfBirth:'31-02-1994'}
    },context),'personal.dateOfBirth');
});

test('LM requires membership, council and document keys', async()=>{
    await rejectField(validateRegistration({...form,membership:undefined},context),'membership');
    await rejectField(validateRegistration({
        ...form,personal:{...personal,councilNumber:''}
    },context),'personal.councilNumber');
    await rejectField(validateRegistration(form,{
        ...context,documents:{photo:'sample/photo.jpg'}
    }),'documents.idProof');
});

test('PLM requires a HOD letter', async()=>{
    const pg = {...form,category:'PLM',registrationCategory:'PG',membership:{number:'PLM-1'}};
    await rejectField(validateRegistration(pg,context),'documents.hodLetter');
    const r = await validateRegistration(pg,{
        ...context,documents:{...context.documents,hodLetter:'sample/hod.pdf'}
    });
    assert.equal(r.membership.type,'PLM');
});

test('Step 1 cannot select Step 2 or Step 3 automatically', async()=>{
    await rejectField(validateRegistration({...foreign,delegateType:''},context),'delegateType');
    await rejectField(validateRegistration({...foreign,registrationCategory:''},context),'registrationCategory');
    await rejectField(validateRegistration({...foreign,registrationCategory:'MEMBER'},context),'registrationCategory');
});

test('Senior requires age above 70 and age proof', async()=>{
    await rejectField(validateRegistration(senior,context),'documents.ageProof');
    await rejectField(validateRegistration({
        ...senior,personal:{...personal,dateOfBirth:'1956-09-11'}
    },seniorContext),'personal.age');
});

test('Free registrations do not create payment attempts',async()=>{
    const r = await validateRegistration({...senior,paymentMode:'CARD'},seniorContext);
    assert.equal(r.feeSummary.totalAmountPayable,0);
    await rejectField(validatePayment(r,{mode:'CARD'}),'payment');
});

test('Up to four guests, with no guest fee supplied by the client',async()=>{
    const four = [...guests,{title:'Ms.'}];
    const r = await validateRegistration({...form,accompanyingPersons:four},context);
    assert.equal(r.accompanyingPersons.length,4);
    await rejectField(validateRegistration({
        ...form,accompanyingPersons:[...four,{title:'Dr.'}]
    },context),'accompanyingPersons');
    await rejectField(validateRegistration({
        ...form,accompanyingPersons:[{title:'Dr.',fee:0}]
    },context),'accompanyingPersons.0.fee');
});

test('All 18 workshops and six masterclasses resolve from the schedule',async()=>{
    const codes = [
        ...Array.from({length:18},(_,i)=>'W'+(i+1)),
        ...Array.from({length:6},(_,i)=>'M'+(i+1))
    ];
    const r = await validateRegistration({...form,sessionCodes:codes},context);
    assert.equal(r.workshops.length,18);
    assert.equal(r.masterclasses.length,6);
    assert.equal(r.workshops[0].startsAt.toISOString(),'2026-09-11T03:30:00.000Z');
    assert.equal(r.masterclasses[5].hall,'D');
});

test('Overlapping different workshops work, duplicates and unknown codes fail',()=>{
    assert.equal(selectSessions(['W7','W8','W9']).length,3);
    for(const codes of [['W1','w1'],['M7'],['W19'],[{code:'W1',fee:1}],'W2']){
        assert.throws(()=>selectSessions(codes),InputError);
    }
});

test('Client cannot override user, documents, date, fees or registration status',async()=>{
    for(const key of ['userId','documents','feeSummary','registrationStatus','createdAt','registrationSlab']){
        await rejectField(validateRegistration({...form,[key]:'invalid'},context),'registration.'+key);
    }
});

test('Reject nested unexpected fields and non-text names',async()=>{
    await rejectField(validateRegistration({...form,personal:{...personal,role:'ADMIN'}},context),'personal.role');
    await rejectField(validateRegistration({...form,personal:{...personal,firstName:123}},context),'personal.firstName');
});

for(const [mode, payable] of [['CARD',6652250],['NEFT',6490000],['QR',6490000]]){
    test(mode+' total for four masterclasses and three guests in paise',async()=>{
        const r = await validateRegistration({
            ...senior,paymentMode:mode,accompanyingPersons:guests,sessionCodes:sessions
        },seniorContext);
        assert.equal(r.feeSummary.grandTotal,6490000);
        const p = await validatePayment(r,mode === 'CARD' ? {mode} : {...transfer,mode});
        assert.equal(p.status,'PENDING');
        assert.equal(p.amount,payable);
        assert.equal(p.currency,'INR');
    });
}

test('Foreign card total is 60475 cents and membership fields are cleared',async()=>{
    const r = await validateRegistration(foreign,context);
    assert.equal(r.membership,undefined);
    assert.equal(r.personal.councilName,undefined);
    const p = await validatePayment(r,{mode:'CARD'});
    assert.equal(p.currency,'USD');
    assert.equal(p.amount,60475);
});

test('Unconfirmed USD fees stay in review and cannot be paid',async()=>{
    for(const extra of [{sessionCodes:['M1']},{accompanyingPersons:guests},{paymentMode:'QR'}]){
        const r = await validateRegistration({...foreign,...extra},context);
        assert.equal(r.feeSummary.status,'REVIEW');
        assert.equal(r.feeSummary.totalAmountPayable,undefined);
        await rejectField(validatePayment(r,r.paymentMode==='QR' ? transfer : {mode:'CARD'}),'payment');
    }
});

test('No payment until a matching mode is selected',async()=>{
    const preview = await validateRegistration(form,context);
    await rejectField(validatePayment(preview,{mode:'CARD'}),'mode');
    const r = await validateRegistration({...form,paymentMode:'QR'},context);
    await rejectField(validatePayment(r,{mode:'NEFT'}),'mode');
    await rejectField(validateRegistration({...form,paymentMode:'CASH'},context),'paymentMode');
});

test('QR and NEFT require a transaction ID, valid date and bank name',async()=>{
    for(const mode of ['QR','NEFT']){
        const r = await validateRegistration({...form,paymentMode:mode},context);
        for(const key of ['transactionId','transactionDate','bankName']){
            await rejectField(validatePayment(r,{...transfer,mode,[key]:''}),key);
        }
        await rejectField(validatePayment(r,{...transfer,mode,transactionDate:'31-02-2026'}),'transactionDate');
    }
});

test('Clients cannot set the payment amount, status, currency or card reference',async()=>{
    const r = await validateRegistration({...form,paymentMode:'CARD'},context);
    for(const field of ['amount','status','currency','verifiedAt']){
        await rejectField(validatePayment(r,{mode:'CARD',[field]:'fake'}),'payment.'+field);
    }
    await rejectField(validatePayment(r,{mode:'CARD',transactionId:'fake'}),'payment');
});