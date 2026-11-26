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
const includeForGet = [
    {
        association: 'Stats',
        attributes: ['StatCategoryName'],
        include: {
            association: 'Entries',
            attributes: ['UserID', 'Value'],
        },
    },
];

const optionsForGet = {
    attributes: attributesForGet,
    include: includeForGet,
};

const prepIsSimpleRequest = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `const [path]`;
        const [path] = req.path.split('/').splice(-1);

        if (path == 'simple') {
            req.IsSimple = true;
        }
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error prepSimpleRequest: ${req.path}, ${catchMessage}`,
            error: err.message
        });
    }
}

module.exports.increment = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        const { Stat } = req.params;
        const {
            UserID,
            BonesID,
        } = req;

        if (!Stat) {
            var output = `No stat provided`;
            logger.warn(output);
            return res.status(204).json(output);
        }

        catchMessage = `BonesStats.increment find User: ${UserID}`;
        const user = await User.findByPk(UserID);

        if (!user) {
            var output = {
                error: `User not found: ${UserID}`
            };
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(204).json(output);
        }

        catchMessage = `BonesStats.increment find BonesStats: ${BonesID}`;
        const bonesStats = await BonesStats.findByPk(BonesID);

        if (!bonesStats) {
            var output = {
                error: `BonesStats not found: ${BonesID}`
            };
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(204).json(output);
        }

        const [statCategory, created] = await StatCategory.findOrCreate({
            where: {
                Name: Stat,
            }
        });

        if (created) {
            logger.info(`BonesStats.increment new StatCategory '${Stat}' added by User [${UserID}]`);
        }

        /*const newEntry = {
            UserID: UserID,
            Value: 1,
        };
        var bonesStatCategory = null;
        if (statCategory) {
            if (created) {
                catchMessage = `BonesStats.increment addCategory[${Stat}]: ${BonesID}`;
                bonesStatCategory = await bonesStats.addCategory(statCategory, {
                    through: {
                        Entries: [newEntry],
                    },
                });
            }
            else {
                catchMessage = `BonesStats.increment findCategory[${Stat}]: ${BonesID}`;
                for (bonesStatSet in bonesStats.Stats) {
                    if (bonesStatSet.StatCategoryName == Stat) {
                        bonesStatCategory = bonesStatSet
                        catchMessage = `BonesStats.increment findCategory[${Stat}].findEntry[${UserID}]: ${BonesID}`;
                        for (entry in bonesStatCategory.Entries) {
                            if (entry.UserID == UserID) {
                                let newValue = entry.Value + 1;
                                catchMessage = `BonesStats.increment findCategory[${Stat}].findEntry[${UserID}].update: ${BonesID}`;
                                await entry.update({
                                    Value: newValue
                                });
                                catchMessage = `BonesStats.increment findCategory[${Stat}].findEntry[${UserID}].reload: ${BonesID}`;
                                await entry.reload();
                                break;
                            }
                        }
                        catchMessage = `BonesStats.increment findCategory[${Stat}].createEntry[${UserID}]: ${BonesID}`;
                        await bonesStatCategory.createEntry(newEntry);
                        break;
                    }
                }
            }
        }

        let lastEncountered;
        const isEncountered = Stat == 'Encountered'
        if (isEncountered
            && bonesStatCategory) {
            lastEncountered = BigInt(new Date() + 621355968000000000n) * 1000n;

            catchMessage = `BonesStats.increment update BonesStats.LastEncountered`;
            if (isEncountered) {
                bonesStats.update({
                    LastEncountered: lastEncountered
                });
            }
        }
        catchMessage = `BonesStats.increment reload BonesStats: ${BonesID}`;
        await bonesStats.reload();*/

        await bonesStats.increment(statCategory, UserID);
        res.status(200).json(bonesStats.plainWithAggregatedStatsDictionary());
    }
    catch (error) {
        var output = {
            message: catchMessage,
            error: error.message
        };
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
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
        catchMessage = `prepSimpleRequest`;
        await prepIsSimpleRequest(req, res);

        catchMessage = `await Bones`;
        const bonesStats = await BonesStats.findByPk(req.BonesID, optionsForGet);

        catchMessage = `if !bonesStats`;
        if (!bonesStats) {
            var output = `BonesStats not found: ${req.BonesID}`;
            logger.warn(output);
            return res.status(204).json(output);
        }

        catchMessage = `var user`;
        var user;
        if (req.UserID) {
            user = await User.findByPk(req.UserID);
        }

        catchMessage = `prepare bonesStats`;
        const [preparedBonesStats, duration] = await this.prepare(bonesStats, user?.wantsSanitizeStats(), req.UserID, req.IsSimple);

        logger.info(`BonesStats.get sending response; took ${new Date() - req.receivedTime} ms`);
        res.status(200).json(preparedBonesStats);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving BonesStats: [${req.BonesID}], ${catchMessage}`,
            error: err.message
        });
    }
};

module.exports.getAll = async (req, res) => {
    var catchMessage = `top of the run`;
    try {
        catchMessage = `prepSimpleRequest`;
        await prepIsSimpleRequest(req, res);

        const startBones = new Date();
        catchMessage = `allBonesStats`;
        const allBonesStats = await BonesStats.findAll({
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
        logger.info(`Finding ${allBonesStats?.length} BonesStats took ${endBones - startBones} ms`);

        catchMessage = `allBonesStats?.length`;
        if ((allBonesStats?.length || 0) == 0) {
            res.status(204).json('No BonesStats, but no errors');
            return;
        }

        catchMessage = `var user`;
        var user;
        if (req.UserID) {
            user = await User.findByPk(req.UserID);
        }

        const startTasks = new Date();
        catchMessage = `let bonesStatsTasks`;
        let bonesStatsTasks = [];
        for (let i = 0; i < allBonesStats.length; i++) {
            try {
                catchMessage = `bonesStatsTasks[${i}]`;
                bonesStatsTasks.push(this.prepare(allBonesStats[i], user?.wantsSanitizeStats(), req.UserID, req.IsSimple, i));
            }
            catch (err) {
                logger.warn(`BonesStats.getAll catch ${catchMessage}: ${err.message}`);
            }
        }

        catchMessage = `let bonesStats`;
        let bonesStats = [];
        let combinedDuration = 0;
        for (let i = 0; i < bonesStatsTasks.length; i++) {
            try {
                catchMessage = `bonesStats[${i}]`;
                let [bonesStat, duration] = await bonesStatsTasks[i];
                combinedDuration += duration;
                if (bonesStat) {
                    bonesStats.push(bonesStat);
                }
            }
            catch (err) {
                logger.warn(`BonesStats.getAll catch ${catchMessage}: ${err.message}`);
            }
        }
        const endTasks = new Date();
        var asyncDuration = endTasks - startTasks;
        logger.info(`${combinedDuration} ms -> ${asyncDuration} ms running async`);
        logger.info(`BonesStats.getAll sending response; took ${new Date() - req.receivedTime} ms (saved ${combinedDuration - asyncDuration} ms running async)`);
        // logger.info(JSON.stringify(bonesJSONs, null, 4));

        res.status(200).json(bonesStats);
    }
    catch (err) {
        logger.caught(res, 500, {
            message: `Error retrieving All BonesStats (${catchMessage})`,
            error: err.message
        });
    }
};