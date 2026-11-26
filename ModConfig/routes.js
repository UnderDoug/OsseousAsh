/*
    ModConfig
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { checkAuth, checkCanDownload, checkCanUpload, requireSelfOrManage, checkCanManage } = require('../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepBonesIDsFilter } = require('../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    router.get('/bones/mod-configs', checkAuth, checkCanDownload, Controller.getAll);
    router.get('/bones/:BonesID/mod-config', prepBonesID, checkAuth, checkCanDownload, Controller.get);
    router.get('/bones/mod-configs/spec', checkAuth, checkCanDownload, Controller.getAllMatchingSpec);
};