// Run from backend with node --test controller.test.js
// These tests call the controller directly without a server or a database.
const test = require('node:test');
const assert = require('node:assert/strict');
const {
    getSessions, previewFees, submitRegistration
} = require('./src/controllers/registrationController');

async function call(handler, body, documents){
    const res = {
        statusCode: 200,
        status(code){
            this.statusCode = code;
            return this;
        },
        json(data){
            return {
                code: this.statusCode,
                body: JSON.parse(JSON.stringify(data))
            };
        }
    };

    return handler({body, documents}, res, error => { throw error; });
}

const foreign = {delegateType:'FOREIGN', registrationCategory:'FOREIGN'};
const senior = {
    delegateType:'INDIAN',
    registrationCategory:'SENIOR',
    sessionCodes:['W7','W8','W9','M1','M2','M4','M5'],
    guestCount:3
};

test('Schedule returns 18 workshops and six masterclasses', async()=>{
    const {body} = await call(getSessions);
    assert.equal(body.sessions.filter(s => s.code.startsWith('W')).length,18);
    assert.equal(body.sessions.filter(s => s.code.startsWith('M')).length,6);
});

test('Step 2 alone leaves the fee summary empty', async()=>{
    const result = await call(previewFees, {delegateType:'FOREIGN'});
    assert.equal(result.code,200);
    assert.equal(result.body.feeSummary,null);
});

test('Step 3 shows the USD card estimate', async()=>{
    const {body} = await call(previewFees, foreign);
    assert.equal(body.feeSummary.currency,'USD');
    assert.equal(body.feeSummary.totalAmountPayable,60475);
});

test('Step 3 must match the selected currency', async()=>{
    const result = await call(previewFees, {...foreign,registrationCategory:'MEMBER'});
    assert.equal(result.code,400);
    assert.equal(result.body.field,'registrationCategory');
});

for(const [mode,amount] of [['CARD',6652250],['NEFT',6490000],['QR',6490000]]){
    test(mode + ' returns the expected amount in paise', async()=>{
        const {code,body} = await call(previewFees,{...senior,paymentMode:mode});
        assert.equal(code,200);
        assert.equal(body.feeSummary.currency,'INR');
        assert.equal(body.feeSummary.totalAmountPayable,amount);
    });
}

test('Unconfirmed foreign add-ons stay in review',async()=>{
    const {body} = await call(previewFees,{...foreign,sessionCodes:['M1']});
    assert.equal(body.feeSummary.status,'REVIEW');
    assert.equal(body.feeSummary.totalAmountPayable,undefined);
});

test('Malformed or manipulated estimates are rejected',async()=>{
    for(const invalid of [
        {guestCount:5}, {guestCount:-1}, {guestCount:1.5},
        {paymentMode:'CASH'}, {sessionCodes:['W5','W5']},
        {sessionCodes:['M7']}, {feeSummary:{totalAmountPayable:1}},
        {registrationSlab:'EARLY_BIRD'}
    ]){
        const {code} = await call(previewFees,{...senior,...invalid});
        assert.equal(code,400);
    }
});

test('Clients cannot assign an account, document paths or confirmation status',async()=>{
    for(const field of ['userId','documents','registrationStatus']){
        const result = await call(submitRegistration,{[field]:'invalid'});
        assert.equal(result.code,400);
        assert.equal(result.body.field,field);
    }
});

test('No trusted uploads means no submission',async()=>{
    const result = await call(submitRegistration,{user:{},registration:{}});
    assert.equal(result.code,400);
    assert.equal(result.body.field,'documents');
});

test('Invalid login input is rejected without exposing the password',async()=>{
    const result = await call(submitRegistration,{
        user:{email:'test@example.org',password:'short'},registration:{}
    },{photo:'sample/photo',idProof:'sample/proof'});
    assert.equal(result.code,400);
    assert.equal(result.body.field,'password');
    assert.ok(!JSON.stringify(result.body).includes('short'));
});