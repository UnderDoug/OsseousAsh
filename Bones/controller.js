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

/*const bonesCreateInclude = [
    {
        association: Bones.BonesSpec,
        required: true,
    },
    {
        association: Bones.BonesStats,
        required: true,
    },
    {
        association: Bones.ModConfig,
        required: true,
    },
];*/

/*const bonesCreateOptions = {
    include: bonesCreateInclude,
}*/

const Ajv = require('ajv');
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
const validate = ajv.compile(schema);

const Uint8ArrayType = Object.getPrototypeOf(Uint8Array)
const byteFormatSuffix = ['B', 'KB', 'MB', 'GB', 'TB'];
const formatBytes = (bytes) => {
    var byteLength = Object.prototype.toString.call(bytes) === '[object Uint8Array]' || bytes instanceof Uint8ArrayType
        ? bytes.byteLength
        : bytes
        ;
    var bytesValue = byteLength;
    for (var i = 0; i < byteFormatSuffix.Length && byteLength >= 1000; i++, byteLength /= 1000)
        bytesValue = byteLength / 1000.0;

    return `${bytesValue.toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 1 })} ${byteFormatSuffix[i]}`;
}

module.exports.create = async (req, res) => {
    /*if (!validate(req.body)) {
        return res.status(400).json({
            error: 'Invalid input',
            details: validate.errors
        });
    }*/
    var catchMessage = 'Top of the run';
    try {
        const rb = req.body;

        // console.log(JSON.stringify(rb, null, 4));

        const userID = rb.UserID || req.user?.ID;
        const userHandle = rb.SaveBonesJSON && rb.SaveBonesJSON.Handle;
        console.log(JSON.stringify({ userID: userID, userHandle: userHandle }, null, 4));

        catchMessage = `createBones findOrCreate User: ${userID}`;
        const [user, userCreated] = await User.unscoped().findOrCreate({
            where: {
                ID: userID,
            },
            defaults: {
                Handle: userHandle,
            },
            attributes: { exclude: User.privateExclIDFields },
            include: [
                {
                    association: User.Bones,
                    required: false,
                },
            ],
        });

        catchMessage = `createBones after findOrCreate User: ${userID}`;

        if (!user) {
            throw new Error(`Failed to create or find user ${userID}`);
        }

        catchMessage = `createBones findOrCreate Bones: ${rb.BonesID}`;
        var [bones, bonesCreated] = await Bones.scope(Bones.forCreateScope).findOrCreate({
            where: {
                ID: rb.BonesID,
            },
            defaults: {
                SaveBonesJSON: rb.SaveBonesJSON,
                UserID: user.ID,
            },
        });

        const updated = false;
        if (!bonesCreated) {
            try {
                if (bones.UserID != userID) {
                    logger.warn(`createBones Bones [${rb.BonesID}] being overwritten by user [${userID}]`);
                }
                catchMessage = `createBones bonesFound Bones (associative update): ${rb.BonesID}`;
                try {
                    let destroyTasks = [
                        { Label: 'BonesSpec', Task: bones.BonesSpec.destroy(), },
                        { Label: 'BonesStats', Task: bones.BonesStats.destroy(), },
                        { Label: 'ModConfig', Task: bones.ModConfig.destroy(), },
                    ];

                    catchMessage = `createBones bonesFound for (task in destroyTasks): ${rb.BonesID}`;
                    for ({ Label, Task } in destroyTasks) {
                        catchMessage = `createBones bonesFound destroyTasks ${Label}: ${rb.BonesID}`;
                        await Task;
                    }

                    await bones.update({
                        ID: rb.BonesID,
                        SaveBonesJSON: rb.SaveBonesJSON,
                        SavGz: null,
                        UserID: user.ID,
                    });
                    updated = true;
                }
                catch (err) {
                    catchMessage += `; caught!`
                    logger.warn(`${catchMessage} with forCreateModConfigFullScope; ${JSON.stringify(err, null, 4)}`);
                    updated = false;
                }

                if (updated
                    && bones) {
                    await bones.reload();
                    logger.info('Updated Bones');
                }
            }
            catch (err) {
                catchMessage += `; caught!`
                logger.warn(`${catchMessage}; ${JSON.stringify(err, null, 4)}`);
            }
        }

        const asyncStart = new Date();
        const taskDurations = [];
        const creationTasks = [
            {
                Label: 'BonesSpec',
                Model: bones.BonesSpec,
                Task: !bones.BonesSpec ? bones.createBonesSpec(rb.BonesSpec) : undefined,
                Callback: async (bonesSpec) => {
                    return bonesSpec;
                },
            },
            {
                Label: 'BonesStats',
                Model: bones.BonesStats,
                Task: !bones.BonesStats ? bones.createBonesStats(rb.BonesStats) : undefined,
                Callback: async (bonesStats) => {
                    let callbackStart = new Date();
                    var rbStats = rb.BonesStats.Stats;
                    const statLabels = Object.keys(rbStats);

                    let statCategoryTasks = [];
                    for (let i = 0; i < statLabels.length; i++) {
                        let statLabel = statLabels[i];
                        catchMessage = `createBones findOrCreate statLabel '${statLabel}': ${rb.BonesID}`;
                        try {
                            let statCategoryOptions = {
                                where: {
                                    Name: statLabel,
                                },
                            };
                            statCategoryTasks.push([statLabel, StatCategory.findOrCreate(statCategoryOptions)]);
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }

                    let addCategoryTasks = [];
                    for (let i = 0; i < statCategoryTasks.length; i++) {
                        let [statLabel, task] = statCategoryTasks[i];
                        catchMessage = `createBones findOrCreate await statCategoryTask[${statLabel}]: ${rb.BonesID}`;
                        try {
                            let [statCategory, created] = await task;
                            if (created) {
                                logger.info(`new StatCategory '${statLabel}' added by User [${userID}]`);
                            }
                            if (statCategory) {
                                catchMessage = `createBones bonesStats.addStat '${statLabel}': ${rb.BonesID}`;
                                let rbEntries = rbStats[statLabel];
                                console.log(JSON.stringify({ Key: statLabel, Value: rbEntries }, null, 4));
                                let through = {};
                                if (rbEntries) {
                                    through = { through: { Entries: rbEntries }, };
                                }
                                catchMessage = `createBones findOrCreate addCategoryTasks.push[${statLabel}]: ${rb.BonesID}`;
                                addCategoryTasks.push([statLabel, bonesStats.addCategory(statCategory, through)]);
                            }
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }

                    for (let i = 0; i < addCategoryTasks.length; i++) {
                        let [statLabel, task] = addCategoryTasks[i];
                        catchMessage = `createBones findOrCreate await addCategoryTasks[${statLabel}]: ${rb.BonesID}`;
                        try {
                            let bonesStatsCategory = await task;
                            console.log(JSON.stringify({ bonesStatsCategory: bonesStatsCategory }, null, 4));
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }
                    taskDurations.push(new Date() - callbackStart);
                    return bonesStats;
                },
            },
            {
                Label: 'ModConfig',
                Model: bones.ModConfig,
                Task: !bones.ModConfig ? bones.createModConfig(rb.ModConfig) : undefined,
                Callback: async (modConfig) => {
                    let callbackStart = new Date();

                    const modRecordTasks = [];
                    for (let i = 0; i < rb.ModConfig.Records.length; i++) {
                        let record = rb.ModConfig.Records[i];
                        try {
                            let version = record.Version || '0.0.0';
                            let modRecordOptions = {
                                attributes: ['Index', 'ID', 'Version', 'Title'],
                                where: {
                                    ID: record.ID,
                                    Version: version
                                },
                                defaults: {
                                    Title: record.Title,
                                }
                            };
                            catchMessage = `createBones findOrCreate record[${i}] [${record.ID}, ${record.Version}]`;
                            modRecordTasks.push(ModRecord.findOrCreate(modRecordOptions));
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }

                    const addModRecordTasks = [];
                    for (let i = 0; i < modRecordTasks.length; i++) {
                        let task = modRecordTasks[i];
                        try {
                            catchMessage = `createBones findOrCreate await modRecordTask[${i}]`;
                            let [modRecord, created] = await task;

                            catchMessage = `createBones addModRecordTasks.push(modRecord[${i}]) [${modRecord.ID}, ${modRecord.Version}]`;
                            addModRecordTasks.push(modConfig.addRecord(modRecord));
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }

                    for (let i = 0; i < addModRecordTasks.length; i++) {
                        let task = addModRecordTasks[i];
                        try {
                            catchMessage = `createBones findOrCreate await addModRecordTask[${i}]`;
                            await task;
                        }
                        catch (err) {
                            logger.warn(`${catchMessage}; ${err.message}`);
                        }
                    }
                    taskDurations.push(new Date() - callbackStart);
                    return modConfig;
                },
            },
        ];

        let creationCallbackTasks = [];
        for (let i = 0; i < creationTasks.length; i++) {
            let { Label, Model, Task, Callback } = creationTasks[i];
            catchMessage = `createBones creationTasks['${Label}']: ${rb.BonesID}`;
            try {
                if (!Model) {
                    catchMessage = `createBones await creationTasks['${Label}']: ${rb.BonesID}`;
                    Model = await Task;
                    bones[Label] = Model;
                    if (Callback) {
                        catchMessage = `createBones creationCallbackTasks.push(Callback(${Label})): ${rb.BonesID}`;
                        creationCallbackTasks.push([Label, Callback(Model)]);
                    }
                }
            }
            catch (err) {
                logger.warn(`${catchMessage}; ${err.message}`);
            }
        }

        for (let i = 0; i < creationCallbackTasks.length; i++) {
            let [label, task] = creationCallbackTasks[i];
            try {
                catchMessage = `createBones await creationCallbackTasks['${label}']: ${rb.BonesID}`;
                await task;
            }
            catch (err) {
                logger.warn(`${catchMessage}; ${err.message}`);
            }
        }
        const asyncDuration = new Date() - asyncStart;

        try {
            catchMessage = `createBones await bones.reload (post creationCallbackTasks): ${rb.BonesID}`;
            await bones.reload(Bones.forOutputCleanInclude);
        }
        catch (err) {
            logger.warn(`${catchMessage}; ${err.message}`);
        }

        if (!bones) {
            throw new Error('null Bones after creation/update');
        }

        catchMessage = `createBones bones.setUser: ${rb.BonesID}`;
        await bones.setUser(user);

        catchMessage = `createBones reload Bones: ${rb.BonesID}`;
        await bones.reload({
            include: Bones.forOutputCleanInclude,
        });

        catchMessage = `createBones user.addBones: ${rb.BonesID}`;
        // await user.addBone(bones);

        catchMessage = `sending response`;
        let resSendTime = new Date();
        let responseTime = resSendTime - req.receivedTime;
        const output = {
            UploadToken: req.basicToken,
            ProcessingTime: responseTime,
            BonesID: rb.BonesID,
            UserID: bones.UserID,
            BonesInfo: bones.SaveBonesJSON != null,
            BonesSpec: bones.get('BonesSpec', { plain: true }) != null,
            BonesStats: bones.get('BonesStats', { plain: true }) != null,
            ModConfig: bones.get('ModConfig', { plain: true }) != null,
            SavGz: {
                Size: `${formatBytes(bones.Size)}`,
                Data: 'to be PUT directly',
            },
            Uploaded: bones.updatedAt,
        };
        logger.info(`createBones sending response; took ${responseTime} ms (saved ${taskDurations.reduce((a, n) => a + n) - asyncDuration} ms running async)`);
        logger.info(JSON.stringify(output, null, 4));
        res.status(201).json(output);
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

module.exports.addSavGz = async (req, res) => {
    var catchMessage = 'Top of the run';
    try {
        const bonesID = uploadTokenRecords[req.basicToken].BonesID;
        const savGz = req.body;

        logger.info(`addBonesSavGz: ${bonesID}`);

        catchMessage = `addBonesSavGz Failed to find Bones: ${bonesID}`;
        var bones = await Bones.unscoped().findByPk(bonesID);

        catchMessage = `addBonesSavGz Failed to update Bones SavGz: ${bonesID}`;
        bones.update({
            SavGz: savGz,
        });
        /*catchMessage = `Failed to save Bones SavGz: ${bonesID}`;
        await bones.save({
            fields: ['SavGz']
        });*/

        catchMessage = `addBonesSavGz Failed to reload Bones: ${bonesID}`;
        await bones.reload();

        catchMessage = `addBonesSavGz Failed to get size: ${bonesID}`;
        var result = {
            BonesID: bonesID,
            SavGz: `${formatBytes(Uint8Array.from(savGz).byteLength)}`,
        };

        catchMessage = `addBonesSavGz Failed to log info: ${bonesID}`;
        logger.info(JSON.stringify({
            method: 'addBonesSavGz',
            success: true,
            result: result,
        }), null, 4);

        try {
            catchMessage = `addBonesSavGz Failed to clearUploadToken: ${req.basicToken}`;
            clearUploadToken(req.basicToken);
        }
        catch (err) {
            logger.warn(`${catchMessage}: ${err.message}`);
        }
        res.status(201).json(result);
    }
    catch (error) {
        logger.error(JSON.stringify({ Message: catchMessage, Error: error.message }, null, 4) );
        res.status(500).json({
            message: catchMessage,
            error: error.message
        });
    }
};

module.exports.manualJoinBones = async (bones, i) => {
    const indexString = i !== undefined ? `[${i}]` : undefined;
    const bonesString = `bones${indexString}`;
    const BonesID = bones?.SaveBonesJSON?.ID || bones?.ID || 'MISSING_BONES';
    const startTme = new Date();
    var endTime;
    var catchMessage = `${bonesString} top of the run`;
    try {
        catchMessage = `${bonesString} bonesSpecTask`;
        let bonesSpecTask = BonesSpec.findByPk(BonesID);

        catchMessage = `${bonesString} bonesStatsTask`;
        let bonesStatsTask = BonesStats.findByPk(BonesID, {
            attributes: { exclude: ['createdAt', 'updatedAt'] },
            include: [
                {
                    association: 'Stats',
                    attributes: ['StatCategoryName'],
                    include: {
                        association: 'Entries',
                        attributes: ['UserID', 'Value'],
                    },
                },
            ],
        });

        catchMessage = `${bonesString} modConfigTask`;
        let modConfigTask = ModConfig.findByPk(BonesID, {
            include: [{
                association: 'Records',
                attributes: ['ID', 'Version', 'Title'],
                through: {
                    attributes: [],
                },
            }],
        });

        catchMessage = `${bonesString}.BonesSpec`;
        bones.BonesSpec = await bonesSpecTask;
        if (!bones.BonesSpec) {
            await bones.destroy();
            throw new Error(`Missing BonesSpec`);
        }

        catchMessage = `${bonesString}.BonesStats`;
        bones.BonesStats = await bonesStatsTask;
        if (!bones.BonesStats) {
            await bones.destroy();
            throw new Error(`Missing BonesStats`);
        }

        catchMessage = `${bonesString}.ModConfig`;
        bones.ModConfig = await modConfigTask;
        if (!bones.ModConfig) {
            await bones.destroy();
            throw new Error(`Missing ModConfig`);
        }

        endTime ??= new Date();
        catchMessage = `return ${bonesString}`;
        return [bones, endTime - startTme];
    }
    catch (err) {
        endTime ??= new Date();
        logger.warn(`manualJoinBones failed manually joining bones${indexString} at catchMessage: ${catchMessage}; ${err.message}`);
        catchMessage = `catch${indexString} ${err.message}`;
        return [null, endTime - startTme];
    }
    finally {
        logger.info(`${bonesString}, ID [${BonesID}] took ${endTime - startTme} ms`);
    }
};

module.exports.prepare = async (bones, wantSanitizeStats, userID, i) => {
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

        let bonesSpecTask = BonesSpec.findByPk(BonesID);
        let bonesStatsTask = BonesStats.findByPk(BonesID, {
            attributes: { exclude: ['createdAt', 'updatedAt'] },
            include: [
                {
                    association: 'Stats',
                    attributes: ['StatCategoryName'],
                    include: {
                        association: 'Entries',
                        attributes: ['UserID', 'Value'],
                    },
                },
            ],
        });
        let modConfigTask = await ModConfig.findByPk(BonesID, {
            include: [{
                association: 'Records',
                attributes: ['ID', 'Version', 'Title'],
                through: {
                    attributes: [],
                },
            }],
        });

        catchMessage = `${bonesJSONString}.BonesSpec`;
        bonesJSON.BonesSpec = await bonesSpecTask;
        if (!bonesJSON.BonesSpec) {
            await bones.destroy();
            throw new Error(`Missing BonesSpec`);
        }

        catchMessage = `${bonesJSONString}.BonesStats`;
        let bonesStats = await bonesStatsTask;
        if (bonesStats) {
            catchMessage = `${bonesJSONString}.BonesStats (plainWithStatsDictionary)`;
            bonesJSON.BonesStats = wantSanitizeStats
                ? bonesStats.plainWithStatsDictionary(userID)
                : bonesStats.plainWithStatsDictionary()
                ;
        }
        else {
            await bones.destroy();
            throw new Error(`Missing BonesStats`);
        }

        catchMessage = `${bonesJSONString}.EnabledMods`;
        bonesJSON.EnabledMods = await modConfigTask;
        if (!bonesJSON.EnabledMods) {
            await bones.destroy();
            throw new Error(`Missing EnabledMods`);
        }

        endTime ??= new Date();
        catchMessage = `return ${bonesJSONString}`;
        return [bonesJSON, endTime - startTme];
    }
    catch (err) {
        endTime ??= new Date();
        logger.warn(`Bones.prepare failed preparing bones${indexString} at catchMessage: ${catchMessage}; ${err.message}`);
        catchMessage = `catch${indexString} ${err.message}`;
        return [null, endTime - startTme];
    }
    finally {
        logger.info(`${bonesJSONString}, ID [${BonesID}] took ${endTime - startTme} ms`);
    }
};

module.exports.getSaveGz = async (req, res) => {
    const { BonesID } = req.params;
    try {
        if (!BonesID) {
            throw new Error('Missing BonesID parameter');
        }
        const bonesInfo = await Bones.findByPk(BonesID, {
            attributes: ['SavGz'],
        });
        if (!bonesInfo) {
            var output = `Bones SavGz not found: ${BonesID}`;
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(204).json(output);
        }

        const buffer = Uint8Array.from(bonesInfo.SavGz);
        logger.info(`Sending SavGz (${formatBytes(buffer)})`);
        res.status(200)
            .set({ 'Content-Type': 'application/octet-stream' })
            .send(buffer);
    }
    catch (error) {
        var output = {
            message: `Error retrieving Bones SavGz: ${BonesID}`,
            error: error.message
        };
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.checkID = async (req, res) => {
    const output = {};
    try {
        const { BonesID } = req;
        output.BonesID = BonesID;
        const bones = await Bones.findByPk(BonesID);
        if (!bones) {
            logger.info(`checkBonesID, BonesID not found: ${BonesID}`);
            return res.status(204).json(false);
        }
        logger.info(`checkBonesID, BonesID found: ${BonesID}`);
        res.status(200).json(true);
    }
    catch (error) {
        output.message = `Error retrieving BonesID: ${BonesID}`;
        output.error = error.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.getAllIDs = async (req, res) => {
    try {
        const bonesInfoIDs = await Bones.findAll({
            attributes: ['ID'],
            where: {
                SavGz: { [Op.not]: null },
            },
            order: [
                ['createdAt', 'DESC']
            ],
        });
        if (!bonesInfoIDs
            || bonesInfoIDs.length == 0) {
            var output = `No BonesIDs, but no errors`;
            logger.warn(JSON.stringify(output, null, 4));
            return res.status(204).json(output);
        }

        res.status(200).json(bonesInfoIDs.map(row => {
            return row.ID;
        }));
    }
    catch (error) {
        var output = {
            message: `Error retrieving All BonesIDs`,
            error: error.message
        };
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.delete = async (req, res) => {
    const bonesID = req.params.BonesID;
    var any = false;
    try {
        var fragments = await this.tidy(bonesID);

        any = fragments.Bones > 0;

        var message = any
            ? `No bones with with BonesID: ${bonesID}`
            : `Deleted bones with BonesID: ${bonesID}`
            ;

        res.status(any ? 200 : 204).json(message);
    }
    catch (error) {
        var output = {
            message: `Error deleting bones with BonesID ${bonesID}`,
            error: error.message
        };
        logger.warn(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.deleteAll = async (req, res) => {
    var deletedBones = 0;
    var any = false;
    try {
        deletedBones = await Bones.destroy({
            truncate: true,
            cascade: true,
            hooks: true,
        });
        any = deletedBones > 0;
    }
    catch (error) {
        var output = {
            message: 'Error deleting Bones',
            error: error.message
        };
        logger.error(`${output}: ${error.message}`);
        res.status(500).json(output);
    }

    var message = any
        ? `Deleted all ${deletedBones} Bones`
        : `No Bones, but no errors`
        ;

    res.status(any ? 200 : 204).json(message);
};

module.exports.tidy = async (BonesID, Fragments, Force) => {
    Fragments ??= {};
    if (!BonesID) {
        return Fragments;
    }
    const forcedString = Force ? ' (Forced)' : '';
    logger.info(`Tidying [${BonesID}]${forcedString}`);
    try {
        const bones = await Bones.scope(Bones.forOutputScope).findByPk(BonesID);
        if (bones) {
            logger.info(`Bones.Destroy`);
            bones.destroy({ force: Force });
            Fragments.Bones ??= 0;
            Fragments.Bones++;
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    try {
        const reports = await Report.unscoped().findAll({
            where: {
                BonesID: BonesID,
            },
            include: Report.Bones,
        });
        if (reports) {
            for (let i = 0; i < reports.length; i++) {
                try {
                    let report = reports[i];
                    logger.info(`Report[${report.ID}].Destroy${forcedString}`);
                    report.destroy({ force: Force });
                    Fragments.Reports ??= 0;
                    Fragments.Reports++;
                }
                catch (err) {
                    logger.warn(`issue tidying Bones (Report[${i}]) [${BonesID}]${forcedString}: ${err.message}`);
                    Fragments.Errors++;
                }
            }
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones (Reports) [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    try {
        const bonesSpec = await BonesSpec.unscoped().findByPk(BonesID, {
            include: BonesSpec.Bones,
        });
        if (bonesSpec) {
            logger.info(`BonesSpec.Destroy${forcedString}`);
            bonesSpec.destroy({ force: Force });
            Fragments.BonesSpecs ??= 0;
            Fragments.BonesSpecs++;
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones (BonesSpec) [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    try {
        const bonesStats = await BonesStats.unscoped().findByPk(BonesID, {
            include: BonesStats.Bones,
        });
        if (bonesStats) {
            logger.info(`BonesStats.Destroy${forcedString}`);
            bonesStats.destroy({ force: Force });
            Fragments.BonesStats ??= 0;
            Fragments.BonesStats++;
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones (BonesStats) [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    try {
        const modConfig = await ModConfig.unscoped().findByPk(BonesID, {
            include: ModConfig.Bones,
        });
        if (modConfig) {
            logger.info(`ModConfig.Destroy${forcedString}${forcedString}`);
            modConfig.destroy({ force: Force });
            Fragments.ModConfigs ??= 0;
            Fragments.ModConfigs++;
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones (ModConfigs) [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    try {
        const modConfigRecords = await ModConfigRecord.unscoped().findAll({
            where: {
                ModConfigID: BonesID,
            },
        });
        if (modConfigRecords) {
            for (let i = 0; i < modConfigRecords.length; i++) {
                try {
                    let modConfigRecord = modConfigRecords[i];
                    logger.info(`ModConfig_Record[${modConfigRecord.ModConfigID}, ${modConfigRecord.ModRecordIndex}].Destroy${forcedString}`);
                    modConfigRecord.destroy({ force: Force });
                    Fragments.ModConfig_Record ??= 0;
                    Fragments.ModConfig_Record++;
                }
                catch (err) {
                    logger.warn(`issue tidying Bones (ModConfig_Record[${i}]) [${BonesID}]${forcedString}: ${err.message}`);
                    Fragments.Errors++;
                }
            }
        }
    }
    catch (err) {
        logger.warn(`issue tidying Bones (ModConfig_Record) [${BonesID}]${forcedString}: ${err.message}`);
        Fragments.Errors++;
    }

    return Fragments;
}

module.exports.tidyAll = async (Force = true) => {
    const forcedString = Force ? ' (Forced)' : '';
    try {
        const allBones = await Bones.unscoped().findAll();

        const bonesTasks = [];
        for (let i = 0; i < allBones.length; i++) {
            let bones = allBones[i];
            bonesTasks.push([bones.ID, this.manualJoinBones(bones, i)]);
        }

        const invalidBonesIDs = [];
        for (let i = 0; i < bonesTasks.length; i++) {
            let [bonesID, task] = bonesTasks[i];
            let bones;
            let duration;

            try {
                [bones, duration] = await task;
            }
            catch (err) {
                invalidBonesIDs.push(bonesID);
                continue;
            }
            if (!bones
                || !bones.SavGz
                || !bones.BonesSpec
                || !bones.BonesStats
                || !bones.ModConfig) {
                invalidBonesIDs.push(bonesID);
                continue;
            }
        }

        logger.info(`Tidying ${invalidBonesIDs?.length || 0} bone fragments${forcedString}...`);
        var fragments = {
            Errors: 0,
        };
        if (invalidBonesIDs) {
            try {
                const tidyBonesTasks = [];
                for (let i = 0; i < invalidBonesIDs.length; i++) {
                    try {
                        let bonesID = invalidBonesIDs[i].ID;
                        tidyBonesTasks.push([bonesID, this.tidy(bonesID, fragments, Force)]);
                    }
                    catch (err) {
                        logger.warn(`issue pushing tidyBonesTasks[${i}] [${bonesID}]${forcedString}: ${err.message}`);
                    }
                }

                for (let i = 0; i < tidyBonesTasks.length; i++) {
                    let bonesID;
                    let task;
                    try {
                        [bonesID, task] = tidyBonesTasks[i];
                        await task;
                    }
                    catch (err) {
                        logger.warn(`issue await tidyBonesTasks[${i}] [${bonesID}]${forcedString}: ${err.message}`);
                    }
                }
            }
            catch (err) {
                logger.error(`Error tidying ${invalidBonesIDs.length} dataless Bones${forcedString}: ${err.message}`);
            }
        }

        logger.info(`Tidying orphans...`);
        const tidyOrphan = async (Label, Instances, ID, ExistingBones, Fragments, Force) => {
            logger.info(`Tidying orphaned ${Label}...`);
            if (Instances?.length) {
                let destroyTasks = [];
                for (let i = 0; i < Instances.length; i++) {
                    try {
                        let instance = Instances[i];
                        if (!ExistingBones
                            || !ExistingBones.includes(instance[ID])) {
                            destroyTasks.push([i, instance.destroy({ force: Force })]);
                        }
                    }
                    catch (err) {
                        logger.warn(`issue tidying orphaned ${Label}[${i}]${forcedString}: ${err.message}`);
                        Fragments.Orphans ??= {};
                        Fragments.Orphans.Errors ??= 0;
                        Fragments.Orphans.Errors++;
                    }
                }

                for (let i = 0; i < destroyTasks.length; i++) {
                    let j;
                    let task;
                    try {
                        [j, task] = destroyTasks[i];
                        await task;
                        Fragments.Orphans ??= {};
                        Fragments.Orphans[Label] ??= 0;
                        Fragments.Orphans[Label]++;
                    }
                    catch (err) {
                        logger.warn(`issue tidying orphaned ${Label}[${j}]${forcedString}: ${err.message}`);
                        Fragments.Orphans ??= {};
                        Fragments.Orphans.Errors ??= 0;
                        Fragments.Orphans.Errors++;
                    }
                }
            }
        }

        const tidyOrphansTasks = [
            {
                Label: 'Report',
                FindAll: Report.unscoped().findAll({ attributes: ['BonesID'] }),
                ID: 'BonesID',
            },
            {
                Label: 'BonesSpec',
                FindAll: BonesSpec.unscoped().findAll({ attributes: ['ID'] }),
                ID: 'ID',
            },
            {
                Label: 'BonesSpec',
                FindAll: BonesStats.unscoped().findAll({ attributes: ['ID'] }),
                ID: 'ID',
            },
            {
                Label: 'ModConfig',
                FindAll: ModConfig.unscoped().findAll({ attributes: ['ID'] }),
                ID: 'ID',
            },
        ];

        const existingBones = allBones?.map((row) => row.ID);
        const tidyOrphanCallbackTasks = [];

        for (let i = 0; i < tidyOrphansTasks.length; i++) {
            let {
                Label,
                FindAll,
                ID,
            } = tidyOrphansTasks[i];
            try {
                let instances = await FindAll;
                tidyOrphanCallbackTasks.push([Label, tidyOrphan(Label, instances, ID, existingBones, fragments, Force)]);
            }
            catch (err) {
                logger.warn(`issue getting instances of ${Label}: ${err.message}`);
                fragments.Orphans ??= {};
                fragments.Orphans.Errors ??= 0;
                fragments.Orphans.Errors++;
            }
        }

        for ([label, task] in tidyOrphanCallbackTasks) {
            try {
                await task;
            }
            catch (err) {
                logger.warn(`issue tidying orphaned ${label} task in tidyOrphanCallbackTasks${forcedString}: ${err.message}`);
                fragments.Orphans ??= {};
                fragments.Orphans.Errors ??= 0;
                fragments.Orphans.Errors++;
            }
        }

        try {
            logger.info(`Tidying orphaned BonesStatsCategories${forcedString}...`);
            const bonesStatsCategories = await BonesStatsCategory.findAll();
            if (bonesStatsCategories?.length) {
                var modConfigExists = {};
                for (let i = 0; i < bonesStatsCategories.length; i++) {
                    let bonesStatsCategory = bonesStatsCategories[i];
                    let bonesStatsID = bonesStatsCategory.BonesStatsID;
                    try {
                        if (modConfigExists[bonesStatsID] === undefined) {
                            let bonesStats = await BonesStats.unscoped().findByPk(bonesStatsID, {
                                attributes: ['ID'],
                            });
                            modConfigExists[bonesStatsID] = bonesStats != null;
                        }
                        if (!modConfigExists[bonesStatsID]) {
                            await bonesStatsCategory.destroy({ force: true });
                            fragments.Orphans ??= {};
                            fragments.Orphans.BonesStatsCategory ??= 0;
                            fragments.Orphans.BonesStatsCategory++;
                        }
                    }
                    catch (err) {
                        logger.warn(`issue tidying orphaned BonesStatsCategory[${i}]${forcedString}: ${err.message}`);
                        fragments.Orphans ??= {};
                        fragments.Orphans.Errors ??= 0;
                        fragments.Orphans.Errors++;
                    }
                }
            }
        }
        catch (err) {
            logger.error(`Error tidying orphaned BonesStatsCategory${forcedString}: ${err.message}`);
            fragments.Errors++;
        }

        try {
            logger.info(`Tidying orphaned ModConfigRecord${forcedString}...`);
            const modConfigRecords = await ModConfigRecord.findAll();
            if (modConfigRecords?.length) {
                var modConfigExists = {};
                for (let i = 0; i < modConfigRecords.length; i++) {
                    let modConfigRecord = modConfigRecords[i];
                    let modConfigID = modConfigRecord.ModConfigID;
                    try {
                        if (modConfigExists[modConfigID] === undefined) {
                            let modConfig = await ModConfig.unscoped().findByPk(modConfigID, {
                                attributes: ['ID'],
                            });
                            modConfigExists[modConfigID] = modConfig != null;
                        }
                        if (!modConfigExists[modConfigID]) {
                            await modConfigRecord.destroy({ force: Force });
                            fragments.Orphans ??= {};
                            fragments.Orphans.ModConfigRecord ??= 0;
                            fragments.Orphans.ModConfigRecord++;
                        }
                    }
                    catch (err) {
                        logger.warn(`issue tidying orphaned ModConfigRecord[${i}]${forcedString}: ${err.message}`);
                        fragments.Orphans ??= {};
                        fragments.Orphans.Errors ??= 0;
                        fragments.Orphans.Errors++;
                    }
                }
            }
        }
        catch (err) {
            logger.error(`Error tidying orphaned ModConfigRecords${forcedString}: ${err.message}`);
            fragments.Errors++;
        }
    }
    catch (error) {
        logger.error(`Error tidying Bones${forcedString} ${error.message}`);
    }
    logger.info(`bone fragments tidied${forcedString}!\n${JSON.stringify(fragments, null, 4)}\n`);
}

module.exports.getIDsMatchingSpec = async (req, res) => {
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

        res.status(200).json(matchingIDs);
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

module.exports.getAllReports = async (req, res) => {
    try {
        const { BonesID } = req;

        const reports = await Report.findAll({
            where: {
                BonesID: BonesID,
            },
            order: [
                ['createdAt', 'DESC']
            ],
        });

        if ((reports?.length || 0) == 0) {
            res.status(204).json({
                message: 'No Reports, but no errors'
            });
            return;
        }

        res.status(200).json(reports);
    }
    catch (error) {
        var output = {
            message: 'Error retrieving All Reports',
            BonesID: BonesID,
            error: error.message
        };
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};

module.exports.deleteAllReports = async (req, res) => {
    const output = {
        deleted: 0,
        errors: {},
    };
    try {
        const { BonesID } = req;

        output.BonesID = BonesID;

        const reports = await Report.findAll({
            where: {
                BonesID: BonesID,
            },
        });

        if ((reports?.length || 0) == 0) {
            res.status(204).json(`No Reports, but no errors`);
            return;
        }

        const deleteReportTasks = [];
        for (report in reports) {
            deleteReportTasks.push([report.ID, report.destroy()]);
        }

        for (deleteReportTask in deleteReportTasks) {
            let [reportID, task] = deleteReportTask;
            try {
                await task;
                output.deleted++;
            }
            catch (err) {
                output.errors.push({
                    ReportID: reportID,
                    message: err.message,
                });
            }
        }

        output.message = `Deleted all Bones Reports`;
        logger.info(JSON.stringify(output, null, 4));
        res.status(200).json(output);
    }
    catch (err) {
        output.message = `Error deleting all Bones Reports`;
        output.error = err.message;
        logger.error(JSON.stringify(output, null, 4));
        res.status(500).json(output);
    }
};