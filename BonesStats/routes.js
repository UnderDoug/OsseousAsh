/*
    BonesStats
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { checkAuth, checkCanDownload, checkCanUpload, requireSelfOrManage, checkCanManage } = require('../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepBonesIDsFilter } = require('../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    router.get('/bones/stat-sets', checkAuth, checkCanManage, Controller.getAll);                                               // all users' complete stats
    router.get('/bones/stat-sets/simple', checkAuth, checkCanDownload, Controller.getAll);                                      // completely anonymous, aggregated stats
    router.get('/bones/stat-sets/:UserID', prepUserID, checkAuth, requireSelfOrManage, Controller.getAll);                      // separates the user's own stats out, requires auth or manage

    router.get('/bones/:BonesID/stat-sets', checkAuth, checkCanManage, prepBonesID, Controller.get);                            // all users' complete stats for the given bones' stat-sets
    router.get('/bones/:BonesID/stat-sets/simple', prepBonesID, checkAuth, checkCanDownload, Controller.get);                   // completely anonymous, aggregated stats for the given bones
    router.get('/bones/:BonesID/stat-sets/:UserID', prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.get);   // separates the user's own stats out for the given bones' stat-sets, requires auth or manage

    router.put('/bones/:BonesID/stat-sets/:Stat', prepBonesID, checkAuth, checkCanDownload, Controller.increment);
};