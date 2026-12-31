const express = require('express');
const exportsController = require('./exports.controller');
const { authGuard, requireRole, requireCapability } = require('../../middlewares/authGuard');
const { validate, exportZipSchema } = require('../../../shared/validations');

const router = express.Router();

router.get('/directory', authGuard, requireRole('admin'), requireCapability('settings_manage'), (req, res, next) => exportsController.listDirectory(req, res, next));
router.post('/archive', authGuard, requireRole('admin'), requireCapability('settings_manage'), validate(exportZipSchema), (req, res, next) => exportsController.downloadArchive(req, res, next));

module.exports = router;
