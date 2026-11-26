/*
    Report
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { checkAuth, requireSelfOrManage } = require('./../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepReportID, prepIsConfirmation } = require('./../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    // upload report
    router.post('/reports', checkAuth, Controller.create);

    // update report
    router.put('/reports/:ReportID', prepReportID, checkAuth, requireSelfOrManage, Controller.update);
    router.put('/reports/:BonesID/:UserID/blocked', prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.update);

    // check report exists from UserID for BonesID
    router.get('/reports/:BonesID/:UserID/confirmation', prepIsConfirmation, prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.check);

    // list report(s)
    router.get('/reports', checkAuth, requireSelfOrManage, Controller.getAll);
    router.get('/reports/:ReportID', prepReportID, checkAuth, requireSelfOrManage, Controller.get);
    router.get('/reports/:BonesID/:UserID', prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.getAll);
    router.get('/reports/:BonesID/:UserID/blocked', prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.getAll);

    // delete report(s)
    router.delete('/reports/:ReportID', prepReportID, checkAuth, requireSelfOrManage, Controller.delete);
    router.delete('/reports/:BonesID/:UserID', prepBonesID, prepUserID, checkAuth, requireSelfOrManage, Controller.deleteAll);
    router.delete('/reports', checkAuth, requireSelfOrManage, Controller.deleteAll);
};