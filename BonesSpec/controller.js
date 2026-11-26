const { logger } = require('../Common/logger');
const { Op } = require('sequelize');
const { uploadTokenRecords, clearUploadToken } = require('../Common/Middlewares/IsPendingUpload');
const {
    User,
    Bones,
    Report,
    BonesSpec,
    BonesStats,
    StatCategory,
    BonesStatsCategory,
    BonesStatsCategoryEntry,
    ModConfig,
    ModRecord,
    ModConfigRecord,
} = require('../Common/models');
const { statusTypes, accessLevels } = User;

const attributesForGet = { exclude: ['updatedAt'] };

module.exports.get = async (req, res) => {
    const BonesID = req.params.BonesID;
    var catchMessage = `top of the run`;
    try {
        catchMessage = `req.user?.ID`;
        const UserID = req.user?.ID;

        catchMessage = `await BonesSpec`;
        const bonesSpec = await BonesSpec.findByPk(BonesID, {
            attributes: attributesForGet,
        });

        catchMessage = `if !bonesSpec`;
        if (!bonesSpec) {
            var output = `BonesSpec not found: ${BonesID}`;
            logger.warn(output);
            return res.status(204).json(output);
        }

        catchMessage = `var user`;
        var user;
        if (UserID) {
            user = await User.findByPk(UserID);
        }

        logger.info(`BonesSpec.get sending response; took ${new Date() - req.receivedTime} ms`);
        res.status(200).json(bonesSpec);
    }
    catch (error) {
        logger.caught(res, 500, {
            message: `Error retrieving BonesSpec: [${BonesID}], ${catchMessage}`,
            error: error.message
        });
    }
};

module.exports.getAll = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `req.params`;
        var {
            from,
            to,
            UserID,
        } = req.params;

        catchMessage = `userID`;
        const userID = req.user?.ID || UserID;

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

        catchMessage = `var filter`;
        var filter;
        catchMessage = `req.body?.BonesIDs`;
        if (req.body?.BonesIDs) {
            filter ??= {}
            filter.ID = { [Op.or]: req.body.BonesIDs }
        }

        const startBones = new Date();
        catchMessage = `allBones`;
        const allBonesSpecs = await BonesSpec.findAll({
            where: filter,
            attributes: attributesForGet,
            order: [
                ['createdAt', 'DESC']
            ],
            offset: offset,
            limit: limit,
        });
        const endBones = new Date();
        logger.info(`Finding ${allBonesSpecs?.length} BonesSpecs took ${endBones - startBones} ms`);

        catchMessage = `allBones?.length`;
        if ((allBonesSpecs?.length || 0) == 0) {
            res.status(204).json('No BonesSpecs, but no errors');
            return;
        }

        catchMessage = `var user`;
        var user;
        if (userID) {
            user = await User.findByPk(userID);
        }

        logger.info(`BonesSpec.getAll sending response; took ${new Date() - req.receivedTime} ms`);
        res.status(200).json(allBonesSpecs);
    }
    catch (error) {
        logger.caught(res, 500, {
            message: `Error retrieving All BonesInfos (${catchMessage})`,
            error: error.message
        });
    }
};