const mongoose = require('mongoose')

const DBconnection = () => {
    return mongoose.connect(process.env.MONGO_URI).then((conn) => {
        console.log(`database connected ${conn.connection.host}`)
        return conn
    }).catch((err) => {
        console.error(`database connection failed: ${err.message}`)
        throw err
    })
}

module.exports = DBconnection
