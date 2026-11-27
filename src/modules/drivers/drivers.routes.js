const express = require('express');
const driversController = require('./drivers.controller');
const { authGuard, requireRole } = require('../../middlewares/authGuard');

const router = express.Router();

router.get('/', authGuard, requireRole('admin', 'owner'), (req, res, next) => driversController.getAll(req, res, next));
router.get('/:id', authGuard, requireRole('admin', 'owner'), (req, res, next) => driversController.getById(req, res, next));
router.post('/', authGuard, requireRole('admin', 'owner'), (req, res, next) => driversController.register(req, res, next));
router.post('/register', authGuard, requireRole('admin', 'owner'), (req, res, next) => driversController.register(req, res, next));
router.patch('/:id/status', authGuard, requireRole('admin', 'owner'), (req, res, next) => driversController.updateStatus(req, res, next));

module.exports = router;
