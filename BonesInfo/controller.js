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

const attributesForGet = ['SaveBonesJSON', 'UserID', 'Size', 'createdAt'];

module.exports.prepare = async (bones, userID, i) => {
    const indexString = i !== undefined ? `[${i}]` : undefined;
    const bonesJSONString = `bonesJSON${indexString}`;
    const BonesID = bones?.SaveBonesJSON?.ID || bones?.ID || 'MISSING_BONES';
    const startTme = new Date();
    var endTime;
    var bonesJSON;
    var catchMessage = `top of the run`;
    try {
        catchMessage = `${bonesJSONString} = bones${indexString}.SaveBonesJSON`;
        bonesJSON = bones.SaveBonesJSON;

        bonesJSON.ID = BonesID || bonesJSON.ID;

        catchMessage = `${bonesJSONString}.IsYou`;
        bonesJSON.IsYou = userID
            && bones.UserID == userID;

        if (bones.Size > 0) {
            catchMessage = `${bonesJSONString}.Size`;
            bonesJSON.Size = bones.Size;
        }

        endTime ??= new Date();
        catchMessage = `return ${bonesJSONString}`;
        return [bonesJSON, endTime - startTme];
    }
    catch (err) {
        endTime ??= new Date();
        logger.warn(`BonesInfo.prepare  failed preparing bones${indexString} at catchMessage: ${catchMessage}; ${err.message}`);
        catchMessage = `catch${indexString} ${err.message}`;
        return [null, endTime - startTme];
    }
    finally {
        logger.info(`${bonesJSONString}, ID [${BonesID}] took ${endTime - startTme} ms`);
    }
}

module.exports.get = async (req, res) => {
    const BonesID = req.params.BonesID;
    var catchMessage = `top of the run`;
    try {
        catchMessage = `req.user?.ID`;
        const UserID = req.user?.ID;

        catchMessage = `await Bones`;
        const bones = await Bones.scope('withData').findByPk(BonesID, {
            attributes: attributesForGet,
        });

        catchMessage = `if !bones`;
        if (!bones) {
            var output = `BonesInfo not found: ${BonesID}`;
            logger.warn(output);
            return res.status(204).json(output);
        }

        catchMessage = `var user`;
        var user;
        if (UserID) {
            user = await User.findByPk(UserID);
        }

        catchMessage = `prepare bones`;
        const [bonesJSON, duration] = await this.prepare(bones, user.ID);

        logger.info(`BonesInfo.get sending response; took ${new Date() - req.receivedTime} ms`);
        res.status(200).json(bonesJSON);
    }
    catch (error) {
        logger.caught(res, 500, {
            message: `Error retrieving BonesInfo: [${BonesID}], ${catchMessage}`,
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
        var filter = {
            SavGz: { [Op.not]: null },
        };
        catchMessage = `req.body?.BonesIDs`;
        if (req.body?.BonesIDs) {
            filter.ID = { [Op.or]: req.body.BonesIDs }
        }

        const startBones = new Date();
        catchMessage = `allBones`;
        const allBones = await Bones.scope('withData').findAll({
            where: filter,
            attributes: attributesForGet,
            order: [
                ['createdAt', 'DESC']
            ],
            offset: offset,
            limit: limit,
        });
        const endBones = new Date();
        logger.info(`Finding ${allBones?.length} BonesInfo took ${endBones - startBones} ms`);

        catchMessage = `allBones?.length`;
        if ((allBones?.length || 0) == 0) {
            res.status(204).json('No BonesInfo, but no errors');
            return;
        }

        catchMessage = `var user`;
        var user;
        if (userID) {
            user = await User.findByPk(userID);
        }

        const startTasks = new Date();
        catchMessage = `let bonesJSONTasks`;
        let bonesJSONTasks = [];
        for (let i = 0; i < allBones.length; i++) {
            try {
                catchMessage = `bonesJSONTasks[${i}]`;
                bonesJSONTasks.push(this.prepare(allBones[i], userID, i));
            }
            catch (err) {
                logger.warn(`BonesInfo.getAll catch ${catchMessage}: ${err.message}`);
            }
        }

        catchMessage = `let bonesJSONs`;
        let bonesJSONs = [];
        let combinedDuration = 0;
        for (let i = 0; i < bonesJSONTasks.length; i++) {
            try {
                catchMessage = `bonesJSONs[${i}]`;
                let [bonesJSON, duration] = await bonesJSONTasks[i];
                combinedDuration += duration;
                if (bonesJSON) {
                    bonesJSONs.push(bonesJSON);
                }
            }
            catch (err) {
                logger.warn(`BonesInfo.getAll catch ${catchMessage}: ${err.message}`);
            }
        }
        const endTasks = new Date();
        var asyncDuration = endTasks - startTasks;
        logger.info(`${combinedDuration} ms -> ${asyncDuration} ms running async`);
        logger.info(`BonesInfo.getAll sending response; took ${new Date() - req.receivedTime} ms (saved ${combinedDuration - asyncDuration} ms running async)`);
        // logger.info(JSON.stringify(bonesJSONs, null, 4));

        res.status(200).json(bonesJSONs);
    }
    catch (error) {
        logger.caught(res, 500, {
            message: `Error retrieving All BonesInfos (${catchMessage})`,
            error: error.message
        });
    }
};