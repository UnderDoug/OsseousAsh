/*
    BonesInfo
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { checkAuth, checkCanDownload, checkCanUpload, requireSelfOrManage, checkCanManage } = require('../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepBonesIDsFilter } = require('../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    router.get('/bones/infos', checkAuth, checkCanDownload, Controller.getAll);
    router.post('/bones/infos', checkAuth, checkCanDownload, Controller.getAll); // include an array of bones IDs in the body
    router.get('/bones/:BonesID/info', prepBonesID, checkAuth, checkCanDownload, Controller.get);
    router.get('/bones/infos/paged/:from-:to', prepBonesIDsFilter, checkAuth, checkCanDownload, Controller.getAll);
};