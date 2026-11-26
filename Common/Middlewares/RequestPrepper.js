const { logger } = require('../logger');
const { Op } = require('sequelize');

const prep = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        if (req.Filter) {
            return;
        }

        catchMessage = `var filter`;
        var filter = {
            SavGz: { [Op.not]: null },
        };

        req.Filter = filter;
    }
    catch (err) {
        err.catch = `Error prep route: ${req.path}, ${catchMessage}`;
        err.status = 500;
        throw err;
    }
};

module.exports.prepBonesID = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        if (req.params?.BonesID) {
            req.BonesID = req.params.BonesID;
        }

        next();
    }
    catch (err) {
        err.catch = `Error prepBonesID: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};

module.exports.prepBonesIDsFilter = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        catchMessage = `req.body?.BonesIDs`;
        if (req.body?.BonesIDs) {
            req.Filter.ID = { [Op.or]: req.body.BonesIDs }
        }

        next();
    }
    catch (err) {
        err.catch = `Error prepBonesIDsFilter: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};

module.exports.prepUserID = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        catchMessage = `const UserID`;
        const UserID = req.params?.UserID || req.body?.UserID;

        catchMessage = `req.UserID`;
        if (UserID) {
            req.UserID = UserID;
        }

        next();
    }
    catch (err) {
        err.catch = `Error prepUserID: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};

module.exports.prepReportID = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        catchMessage = `const ReportID`;
        const ReportID = req.params?.ReportID

        catchMessage = `req.ReportID`;
        if (ReportID) {
            req.ReportID = ReportID;
        }

        next();
    }
    catch (err) {
        err.catch = `Error prepReportID: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};

module.exports.prepPagination = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        catchMessage = `req.params`;
        var {
            from,
            to,
        } = req.params;

        catchMessage = `!to`;
        if (!to) {
            from = 0;
            to = 0;
        }

        catchMessage = `from > to`;
        if (from > to) {
            [from, to] = [to, from];
        }

        catchMessage = `offset`;
        var offset = from;
        var limit = Math.max(0, from - to);

        catchMessage = `limit === 0`;
        if (limit === 0) {
            limit = null;
        }

        catchMessage = `req.Offset`;
        if (offset) {
            req.Offset = offset;
        }

        catchMessage = `req.Limit`;
        if (limit) {
            req.Limit = limit;
        }

        next();
    }
    catch (err) {
        err.catch = `Error prepPagination: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};

module.exports.prepIsConfirmation = (req, res, next) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prep`;
        prep(req, res);

        catchMessage = `const [path]`;
        const [path] = req.path.split('/').splice(-1);

        if (path == 'confirmation') {
            req.IsConfirmation = true;
        }
        next();
    }
    catch (err) {
        err.catch = `Error prepIsConfirmation: ${req.path}, ${catchMessage}`;
        err.status = 500;
        next(err);
    }
};