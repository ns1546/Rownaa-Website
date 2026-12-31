const express = require('express');
const authController = require('./auth.controller');
const { authGuard, optionalAuth, requireRole, requireCapability } = require('../../middlewares/authGuard');
const { validate } = require('../../middlewares/validator');
const {
    loginSchema,
    enable2faSchema,
    disable2faSchema,
    registerSchema,
    changePasswordSchema,
    forgotPasswordSchema,
    verifyEmailSchema,
    resendVerificationSchema,
    resetPasswordSchema,
    googleAuthSchema,
    requestLoginCodeSchema,
    verifyLoginCodeSchema
} = require('../../../shared/validations');

const router = express.Router();

router.get('/providers', (req, res, next) => authController.providers(req, res, next));
router.post('/register', validate(registerSchema), (req, res, next) => authController.register(req, res, next));
router.post('/verify-email', validate(verifyEmailSchema), (req, res, next) => authController.verifyEmail(req, res, next));
router.post('/resend-verification', validate(resendVerificationSchema), (req, res, next) => authController.resendVerification(req, res, next));
router.post('/login', validate(loginSchema), (req, res, next) => authController.login(req, res, next));
router.post('/admin-gate/:slug/login', validate(loginSchema), (req, res, next) => authController.adminGateLogin(req, res, next));
router.get('/2fa/status', authGuard, requireRole('admin'), (req, res, next) => authController.get2faStatus(req, res, next));
router.post('/2fa/setup', authGuard, requireRole('admin'), (req, res, next) => authController.setup2fa(req, res, next));
router.post('/2fa/enable', authGuard, requireRole('admin'), validate(enable2faSchema), (req, res, next) => authController.enable2fa(req, res, next));
router.post('/2fa/disable', authGuard, requireRole('admin'), validate(disable2faSchema), (req, res, next) => authController.disable2fa(req, res, next));
router.post('/request-login-code', validate(requestLoginCodeSchema), (req, res, next) => authController.requestLoginCode(req, res, next));
router.post('/verify-login-code', validate(verifyLoginCodeSchema), (req, res, next) => authController.verifyLoginCode(req, res, next));
router.post('/google', validate(googleAuthSchema), (req, res, next) => authController.googleAuth(req, res, next));
router.get('/google/start', (req, res, next) => authController.googleOAuthStart(req, res, next));
router.get('/google/callback', (req, res, next) => authController.googleOAuthCallback(req, res, next));
router.post('/forgot-password', validate(forgotPasswordSchema), (req, res, next) => authController.forgotPassword(req, res, next));
router.post('/reset-password', validate(resetPasswordSchema), (req, res, next) => authController.resetPassword(req, res, next));
router.put('/password', authGuard, validate(changePasswordSchema), (req, res, next) => authController.changePassword(req, res, next));
router.get('/me', optionalAuth, (req, res, next) => authController.me(req, res, next));
router.get('/me/export-data', authGuard, (req, res, next) => authController.exportMyData(req, res, next));
router.post('/me/delete-account', authGuard, (req, res, next) => authController.deleteMyAccount(req, res, next));
router.post('/logout', optionalAuth, (req, res) => authController.logout(req, res));
router.get('/blocked', authGuard, requireRole('admin'), requireCapability('settings_manage', 'staff_manage'), (req, res, next) => authController.getBlockedLogins(req, res, next));
router.post('/unblock', authGuard, requireRole('admin'), requireCapability('settings_manage', 'staff_manage'), (req, res, next) => authController.unblockLogin(req, res, next));
router.get('/health', (req, res) => res.json({ status: 'ok', service: 'auth-service' }));

module.exports = router;
