/*
    User
*/
module.exports.registerRoutes = async (router) => {
    const { request } = require('express');
    const { checkAuth, checkCanDownload, checkCanUpload, checkCanManage, requireSelfOrManage } = require('./../Common/Middlewares/IsAuthenticated');
    const { prepBonesID, prepUserID, prepBonesIDsFilter } = require('./../Common/Middlewares/RequestPrepper');
    const Controller = require('./controller');

    // public userID ability to upload to this server as a true/false
    router.get('/users/:UserID/upload-eligibility', prepUserID, Controller.getCanUp);

    // new user
    router.post('/users', Controller.createUser);

    // update user
    router.put('/users/:UserID', prepUserID, checkAuth, checkCanManage, Controller.updateUser);                     // private
    router.put('/users/:UserID/handle', prepUserID, checkAuth, requireSelfOrManage, Controller.updateUserHandle);   // public
    router.put('/users/:UserID/password', prepUserID, checkAuth, requireSelfOrManage, Controller.updateUserHandle); // public

    // procure a jwt-token
    // include 'basic password' authorization header.
    // returns tokenized UserID and SessionID
    router.get('/users/:UserID/session', prepUserID, Controller.getSession);

    // display only user handle, status, access, created date and updated date of every user
    router.get('/users', Controller.getAllUsers);

    router.get('/users/:UserID/status', prepUserID, Controller.getUserStatus);
    router.get('/users/:UserID/handle', prepUserID, Controller.getUserHandle);

    // display all details (obfuscated password if one exists) of a given user.
    router.get('/users/:UserID', prepUserID, checkAuth, requireSelfOrManage, Controller.getUser);

    // reports related
    router.get('/users/:UserID/reports', prepUserID, checkAuth, requireSelfOrManage, Controller.getAllReports);
    router.delete('/users/:UserID/reports', prepUserID, checkAuth, requireSelfOrManage, Controller.deleteAllReports);
};