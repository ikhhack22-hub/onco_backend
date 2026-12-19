//global error handling
const globalError = (err, req, res, next) => {
    if (res.headersSent) {
        return next(err);
    }

    err.statusCode = err.statusCode || 500;
    err.status = err.status || 'error';

    // Always send a response; default to the safe (production) shape unless in development.
    if (process.env.NODE_ENV === 'development') {
        return sendErrorForDev(err, res);
    }
    return sendErrorForProd(err, res);
};

const sendErrorForDev = (err, res) => {
    return res.status(err.statusCode).json({
        status: err.status,
        error: err,
        message: err.message,
        stack: err.stack
    });
};
const sendErrorForProd = (err, res) => {
    return res.status(err.statusCode).json({
        status: err.status,
        message: err.message
    });
};

module.exports = globalError;
