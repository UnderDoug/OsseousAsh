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

const attributesForGet = { exclude: ['createdAt'] };
const includeRecordsForGet = {
    association: 'Records',
    attributes: ['ID', 'Version', 'Title'],
    through: {
        attributes: [],
    },
};
const includeForGet = [includeRecordsForGet];

const optionsForGet = {
    attributes: attributesForGet,
    include: includeForGet,
};

module.exports.prepare = async (bonesStats, wantSanitizedStats, userID, isSimple, i) => {
    const indexString = i !== undefined ? `[${i}]` : undefined;
    const bonesStatsString = `bonesStats${indexString}`;
    const BonesID = bonesStats?.ID || 'MISSING_BONES';
    const startTme = new Date();
    var endTime;
    var plainBonesStats;
    var catchMessage = `top of the run`;
    try {
        if (isSimple) {
            plainBonesStats = bonesStats.plainWithAggregatedStatsDictionary();
        }
        else {
            plainBonesStats = wantSanitizedStats
                ? bonesStats.plainWithStatsDictionary(userID)
                : bonesStats.plainWithStatsDictionary()
                ;
        }

        endTime ??= new Date();
        catchMessage = `return ${bonesStatsString}`;
        return [plainBonesStats, endTime - startTme];
    }
    catch (err) {
        endTime ??= new Date();
        logger.warn(`BonesStats.prepare failed preparing bones${indexString} at catchMessage: ${catchMessage}; ${err.message}`);
        catchMessage = `catch${indexString} ${err.message}`;
        return [null, endTime - startTme];
    }
    finally {
        logger.info(`${bonesStatsString}, ID [${BonesID}] took ${endTime - startTme} ms`);
    }
};

module.exports.get = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `await ModCOnfig`;
        const modConfig = await ModConfig.findByPk(req.BonesID, optionsForGet);

        catchMessage = `if !modConfig`;
        if (!modConfig) {
            var output = `ModConfig not found: ${req.BonesID}`;
            logger.warn(output);
            return res.status(204).json(output);
        }

        logger.info(`ModConfig.get sending response; took ${new Date() - req.receivedTime} ms`);
        // logger.info(JSON.stringify(modConfig, null, 4));
        res.status(200).json(modConfig);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving ModConfig: [${req.BonesID}], ${catchMessage}`,
            error: err.message
        });
    }
};

module.exports.getAll = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        const startBones = new Date();
        catchMessage = `allModConfigs`;
        const allModConfigs = await ModConfig.findAll({
            where: req.Filter,
            attributes: attributesForGet,
            include: includeForGet,
            order: [
                ['createdAt', 'DESC']
            ],
            offset: req.Offset,
            limit: req.Limit,
        });
        const endBones = new Date();
        logger.info(`Finding ${allModConfigs?.length} ModConfigs took ${endBones - startBones} ms`);

        catchMessage = `allModConfigs?.length`;
        if ((allModConfigs?.length || 0) == 0) {
            res.status(204).json('No ModConfigs, but no errors');
            return;
        }

        logger.info(`ModConfig.getAll sending response; took ${new Date() - req.receivedTime}`);
        // logger.info(JSON.stringify(bonesJSONs, null, 4));

        res.status(200).json(allModConfigs);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving All ModConfigs (${catchMessage})`,
            error: err.message
        });
    }
};

module.exports.getAllMatchingSpec = async (req, res) => {
    try {
        const playerSpec = BonesSpec.wildcardSpec(req.query);

        const bonesSpecs = await BonesSpec.findAll({
            attributes: attributesForGet,
            order: [
                ['createdAt', 'DESC']
            ],
        });
        if ((bonesSpecs?.length || 0) == 0) {
            res.status(204).json({
                message: 'No BonesSpecs, but no errors'
            });
            return;
        }

        if (!playerSpec) {
            return res.status(200).json(bonesSpecs);
        }

        var isWithinSpecTasks = [];
        for (let i = 0; i < bonesSpecs.length; i++) {
            isWithinSpecTasks.push(bonesSpecs[i].isWithinSpec(playerSpec));
        }

        var matchingIDs = [];
        for (isWithinSpecTask in isWithinSpecTasks) {
            let bonesSpec = await isWithinSpecTask;
            if (bonesSpec) {
                matchingIDs.push(bonesSpec.ID);
            }
        }

        if (!matchingIDs) {
            res.status(204).json(`No BonesSpec within provided PlayerSpec, but no errors`);
            return;
        }

        const modConfigs = await ModConfig.findAll({
            attributes: attributesForGet,
            where: {
                ID: { [Op.or]: matchingIDs },
            },
            order: [
                ['createdAt', 'DESC']
            ],
            include: [
                includeRecordsForGet,
                {
                    association: ModConfig.Bones,
                    required: true,
                    attributes: ['ID'],
                },
            ],
        })

        if ((modConfigs?.length || 0) == 0) {
            res.status(204).json(`No ModConfigs for BonesSpecs within provided PlayerSpec, but no errors`);
            return;
        }

        res.status(200).json(modConfigs);
    }
    catch (err) {
        var output = {
            message: `Error retrieving BonesSpecs matching PlayerSpec: ${playerSpec}`,
            error: err.message
        }
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};