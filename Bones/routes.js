/*
    Bones
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { assignUploadToken, checkUploadAuth } = require('../Common/Middlewares/IsPendingUpload');
    const { checkAuth, checkCanDownload, checkCanUpload, requireSelfOrManage, checkCanManage } = require('../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepBonesIDsFilter, prepIsConfirmation } = require('./../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    // upload bones
    router.post('/bones', checkAuth, checkCanUpload, assignUploadToken, Controller.create);
    router.put('/bones/:BonesID/bytes-gz', prepBonesID, checkAuth, checkCanUpload, checkUploadAuth, Controller.addSavGz);

    // download bones
    router.get('/bones/:BonesID/bytes-gz', prepBonesID, checkAuth, checkCanDownload, Controller.getSaveGz);

    // list IDs
    router.get('/bones/:BonesID/confirmation', prepIsConfirmation, prepBonesID, Controller.checkID);
    router.get('/bones/ids', Controller.getAllIDs);
    router.get('/bones/IDs/spec', checkAuth, checkCanDownload, Controller.getIDsMatchingSpec);

    // delete bones
    router.delete('/bones/:BonesID', prepBonesID, checkAuth, requireSelfOrManage, Controller.delete);
    router.delete('/bones', checkAuth, requireSelfOrManage, Controller.deleteAll);

    // report related
    router.get('/bones/:BonesID/reports', prepBonesID, checkAuth, requireSelfOrManage, Controller.getAllReports);
    router.delete('/bones/:BonesID/reports', prepBonesID, checkAuth, requireSelfOrManage, Controller.deleteAllReports);
};