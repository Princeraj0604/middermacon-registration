const path = require('node:path');
const {once} = require('node:events');

require('dotenv').config({
    path: path.join(__dirname, '.env'),
    quiet: true
});

const express = require('express');
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(express.json());


// Server and Database Testing
app.get('/health', async function(req, res){

    try{
        await mongoose.connection.db.command({ping: 1});

        res.json({
            server: 'running',
            database: 'connected'
        });

    }catch{
        res.status(503).json({
            server: 'running',
            database: 'unavailable'
        });
    }
});


// Start Server
async function startServer(){

    if(!process.env.MONGO_URI?.trim()){
        console.error('Set MONGO_URI in backend/.env');
        process.exitCode = 1;
        return;
    }

    if(!Number.isInteger(port) || port < 1 || port > 65535){
        console.error('Invalid PORT in backend/.env');
        process.exitCode = 1;
        return;
    }

    await connectDB();

    const server = app.listen(port, '127.0.0.1');

    await once(server, 'listening');

    console.log(
        'Server running at http://127.0.0.1:' + port + '/health'
    );
}


startServer().catch(async function(error){

    console.error('Startup failed', error.code || error.name);

    await mongoose.disconnect();

    process.exitCode = 1;
});