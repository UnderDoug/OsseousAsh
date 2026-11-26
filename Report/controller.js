const { logger } = require('../Common/logger');
const { Op } = require('sequelize');
const { Report } = require('../Common/Models/Report');
const { Bones } = require('../Common/Models/Bones');
const { User } = require('../Common/Models/User');

/*const Ajv = require('ajv');
const ajv = new Ajv();
const schema = {
    type: 'object',
    required: ['BonesID', 'SaveBonesJSON'],
    properties: {
        BonesID: {
            type: 'string',
            minLength: 36,
            maxLength: 36,
        },
        SaveBonesJSON: {
            type: 'object',
        }
    }
};
const validate = ajv.compile(schema);*/

const prepIsBlockedRequest = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `const [path]`;
        const [path] = req.path.split('/').splice(-1);

        if (path == 'blocked') {
            req.IsBlocked = true;
        }
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error prepIsBlockedRequest: ${req.path}, ${catchMessage}`,
            error: err.message
        });
    }
}

module.exports.create = async (req, res) => {
    /*if (!validate(req.body)) {
        return res.status(400).json({
            error: 'Invalid input',
            details: validate.errors
        });
    }*/
    const output = {
        message: `Report created`,
    };
    var catchMessage = `top of the run`;
    try {
        const { Report } = req.body;
        const { BonesID, UserID } = Report;

        output.BonesID = BonesID;
        output.UserID = UserID;

        catchMessage = `create Report`;
        const report = await Report.create(Report);

        res.status(201).json(report);
    }
    catch (err) {
        output.message = `Failed to create report`
        output.catch = catchMessage
        output.error = err.message
        logger.warn(JSON.stringify(output, null, 4));
        logger.caught(res, 500, output);
    }
};

module.exports.update = async (req, res) => {
    const output = {};
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prepIsBlockedRequest`;
        await prepIsBlockedRequest(req, res);

        catchMessage = `= req`;
        const {
            UserID,
            BonesID,
            ReportID,
        } = req;

        catchMessage = `const conditions`;
        const conditions = {};
        if (BonesID) {
            catchMessage = `BonesID`;
            output.BonesID = BonesID;
            conditions.BonesID = BonesID;
        }
        if (UserID) {
            catchMessage = `UserID`;
            output.UserID = UserID;
            conditions.UserID = UserID;
        }
        if (ReportID) {
            catchMessage = `ReportID`;
            output.ReportID = ReportID;
            conditions.ReportID = ReportID;
        }
        catchMessage = `output.BlockedOnly`;
        output.BlockedOnly = req.IsBlocked || false;

        catchMessage = `const Updates`;
        const Updates = req.body?.Updates;

        catchMessage = `const Update`;
        const Update = req.body?.Update;

        catchMessage = `await Report`;
        const reports = await Report.findAll({
            where: conditions,
        });

        catchMessage = `reports?.length`;
        if ((reports?.length || 0) == 0) {
            res.status(204).json(`No Reports, but no errors`);
            return;
        }

        const updateTasks = [];
        for (let i = 0; i < reports.length; i++) {
            let report = reports[i];
            let update = Update
            if (!update
                && Updates?.length > 0) {
                if (Updates.length <= i) {
                    update = Updates[i];
                }
                else {
                    let warning = `too few Report Updates provided to ${req.path} at index ${i}; have ${Updates.length}, expected at least ${reports.length}`;
                    output.warnings ??= [];
                    output.warnings.push({ ReportID: report.ID, warning: warning })
                    logger.warn(warning);
                }
            }
            if (req.IsBlocked) {
                update = {
                    Blocked: !report.Blocked,
                }
            }
            let updateTask = report.update(update);
            updateTasks.push([report, update, updateTask]);
        }

        for (updateTask in updateTasks) {
            let [report, update, task] = updateTask;
            try {
                await task;
                output.successes ??= [];
                output.successes.push({ ReportID: ReportID, update: update });
            }
            catch (err) {
                output.errors ??= [];
                output.successes.push({ ReportID: ReportID, error: err.message });
            }
        }

        catchMessage = `sending reponse`;
        output.message = `Updates Reports`;
        logger.info(JSON.stringify(output, null, 4));
        res.status(200).json(output);
    }
    catch (err) {
        output.message = `Error retreiving all Reports`;
        output.catchMessage = catchMessage;
        output.error = err.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.check = async (req, res) => {
    try {
        const { UserID, BonesID } = req;

        const reports = await Report.findAll({
            where: {
                UserID: UserID,
                BonesID: BonesID,
            },
        });

        if ((reports?.length || 0) == 0) {
            res.status(204).json(`No Reports, but no errors`);
            return;
        }

        var anyBlocked = false;
        for (let i = 0; i < reports.length; i++) {
            if (reports[i].Blocked) {
                anyBlocked = true;
                break;
            }
        }

        return res.status(200).json({
            reports: reports.length,
            blocked: anyBlocked,
        });
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving Reports`,
            BonesID: BonesID,
            UserID: UserID,
            error: err.message
        });
    }
};

module.exports.getReport = async (req, res) => {
    try {
        const ReportID = req.ReportID
        const report = await Report.findByPk(ReportID);

        if (!report) {
            return res.status(204).json(`Report not found: ${ReportID}`);
        }

        res.status(200).json(report);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving Report: ${reportID}`,
            error: err.message
        });
    }
};

module.exports.get = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prepIsBlockedRequest`;
        await prepIsBlockedRequest(req, res);

        const {
            UserID,
            BonesID,
            ReportID,
        } = req;

        var conditions = {};

        if (UserID) {
            conditions.UserID = UserID;
        }
        if (BonesID) {
            conditions.BonesID = BonesID;
        }
        if (ReportID) {
            conditions.ID = ReportID;
        }

        if (!UserID
            && !BonesID) {
            var output = {
                message: 'Request requires at least one of BonesID or UserID',
            };
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(500).json(output);
        }
           
        const reports = await Report.findAll({
            where: conditions,
            order: [
                ['createdAt', 'DESC']
            ],
        });

        if ((reports?.length || 0) == 0) {
            res.status(204).json(`No Reports, but no errors`);
            return;
        }

        res.status(200).json(reports);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving Reports`,
            BonesID: BonesID,
            UserID: UserID,
            catchMessage: catchMessage,
            error: err.message
        });
    }
};

module.exports.getAll = async (req, res) => {
    const output = {};
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prepIsBlockedRequest`;
        await prepIsBlockedRequest(req, res);

        catchMessage = `= req`;
        const { ReportID } = req;
        output.ReportID = ReportID;

        catchMessage = `await Report`;
        const report = await Report.findByPk(ReportID);

        catchMessage = `reports?.length`;
        if (!report) {
            res.status(204).json(`Report with ID ${ReportID} not found`);
            return;
        }

        catchMessage = `sending reponse`;
        output.message = `Retreived Report with ID ${ReportID}`;
        output.report = report;
        logger.info(JSON.stringify(output, null, 4));
        res.status(200).json(report);
    }
    catch (err) {
        output.message = `Error retreiving Report with ID ${ReportID}`;
        output.catchMessage = catchMessage;
        output.error = err.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.delete = async (req, res) => {
    const output = {};
    try {
        const ReportID = req.ReportID;
        output.ReportID = ReportID;

        const report = await Report.findByPk(ReportID);

        if (!report) {
            output.message = `Report not found: ${ReportID}`;
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(204).json(output.message);
        }

        output.message = `Deleted Report with ID: ${ReportID}`;
        logger.info(JSON.stringify(output, null, 4));
        res.status(200).json(output);
    }
    catch (err) {
        output.message = `Error deleting Report: ${ReportID}`;
        output.error = err.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output.message);
    }
};

module.exports.deleteAll = async (req, res) => {
    const output = {
        deleted: 0,
        errors: {},
    };
    var catchMessage = `top of the run`;
    try {
        catchMessage = ` = req`;
        const { BonesID, UserID } = req;

        catchMessage = `const conditions`;
        const conditions = {};
        if (BonesID) {
            catchMessage = `BonesID`;
            output.BonesID = BonesID;
            conditions.BonesID = BonesID;
        }
        if (UserID) {
            catchMessage = `UserID`;
            output.UserID = UserID;
            conditions.UserID = UserID;
        }

        catchMessage = `await Report`;
        const reports = await Report.findAll({
            where: conditions,
        });

        catchMessage = `reports?.length`;
        if ((reports?.length || 0) == 0) {
            res.status(204).json(`No Reports, but no errors`);
            return;
        }

        catchMessage = `deleteReportTasks`;
        const deleteReportTasks = [];
        for (report in reports) {
            catchMessage = `report.ID #${report.ID} in reports`;
            deleteReportTasks.push([report.ID, report.destroy()]);
        }

        catchMessage = `in deleteReportTasks`;
        for (deleteReportTask in deleteReportTasks) {;
            let [reportID, task] = deleteReportTask;
            try {
                catchMessage = `report.ID #${reportID} await task`;
                await task;
                output.deleted++;
            }
            catch (err) {
                catchMessage = `report.ID #${reportID} catch`;
                output.errors.push({
                    ReportID: reportID,
                    message: err.message,
                });
            }
        }

        catchMessage = `sending reponse`;
        output.message = `Deleted all Reports`;
        logger.info(JSON.stringify(output, null, 4));
        res.status(200).json(output);
    }
    catch (err) {
        output.message = `Error deleting all Reports`;
        output.error = err.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};