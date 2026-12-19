const mongoose = require('mongoose')

const DBconnection = () => {
    mongoose.connect(process.env.MONGO_URI).then((conn) => {
        console.log(`database connected ${conn.connection.host}`)
    }).catch((err) => {
        console.error(`database connection failed: ${err.message}`)
    })
}

module.exports = DBconnection