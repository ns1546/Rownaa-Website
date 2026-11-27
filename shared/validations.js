const { z } = require('zod');

// Shared Middleware
const validate = (schema) => (req, res, next) => {
    try {
        req.body = schema.parse(req.body);
        next();
    } catch (err) {
        return res.status(400).json({ success: false, error: 'Payload validation failed', details: err.errors });
    }
};

// Auth Schemas
const loginSchema = z.object({
    username: z.string().min(3).max(50),
    password: z.string().min(6).max(100),
});

const registerSchema = z.object({
    username: z.string().min(3).max(50),
    password: z.string().min(6).max(100),
    name: z.string().min(2).max(100),
    role: z.enum(['customer', 'owner']).optional(),
});

// Booking Schemas (Backwards-compatible with passthrough for structured v2 params)
const createBookingSchema = z.object({
    service: z.string().min(2).max(120),
    vehicle: z.string().min(1).max(120).optional(),
    vehicleId: z.string().max(100).optional(),
    serviceType: z.string().max(60).optional(),
    subType: z.enum(['wedding_groom', 'wedding_guest', 'event']).optional(),
    customerName: z.string().max(300).optional(),
    customerPhone: z.string().max(300).optional(),
    pickupLocation: z.string().max(300).optional(),
    dropoffLocation: z.string().max(300).optional(),
    ownerId: z.string().max(100).optional(),
    price: z.string().max(80).optional(),
    dateTime: z.string().max(300).optional(),
    distance: z.number().min(0).max(5000).optional(),
    distanceKm: z.number().min(0).max(5000).optional(),
    nights: z.number().int().min(0).max(60).optional(),
    extraHours: z.number().min(0).max(48).optional(),
    quantity: z.number().int().min(1).max(50).optional(),
    approximateGuestCount: z.number().int().min(0).max(10000).optional(),
    vehicleRows: z.array(z.object({
        category: z.string().min(1).max(80),
        quantity: z.number().int().min(1).max(50)
    })).max(20).optional(),
    rows: z.array(z.object({
        category: z.string().min(1).max(80),
        quantity: z.number().int().min(1).max(50)
    })).max(20).optional(),
}).passthrough();

const updateBookingStatusSchema = z.object({
    status: z.enum(['Pending', 'Confirmed', 'In Progress', 'Ongoing', 'Completed', 'Cancelled']).optional(),
    vehicle: z.string().max(150).optional(),
    vehicleId: z.string().max(100).optional(),
    driverId: z.string().max(100).optional(),
    assignmentId: z.string().max(100).optional(),
    driverName: z.string().max(150).optional(),
    driverPhone: z.string().max(50).optional(),
});

const quoteBookingSchema = z.object({
    carFare: z.number().positive(),
    decorationCharge: z.number().min(0).optional(),
    decorationTier: z.enum(['none', 'standard', 'premium']).optional(),
    advancePercent: z.number().min(0).max(100).optional(),
    notes: z.string().max(1000).optional(),
}).passthrough();

const assignBookingSchema = z.object({
    vehicleId: z.string().min(1),
    driverId: z.string().min(1).optional(),
    assignmentId: z.string().optional(),
    rowIndex: z.number().int().min(0).optional(),
    slotIndex: z.number().int().min(0).optional(),
    rowCarFare: z.number().min(0).optional(),
}).passthrough();

const swapDriverSchema = z.object({
    driverId: z.string().min(1),
    assignmentId: z.string().optional(),
}).passthrough();

const confirmQuoteSchema = z.object({
    advancePaid: z.number().min(0).optional(),
    paymentMethod: z.string().max(60).optional(),
    transactionRef: z.string().max(120).optional(),
}).passthrough();

// Pricing Schema
const calculatePricingSchema = z.object({
    service: z.string().min(1).max(60),
    category: z.string().optional(),
    ambulanceCategoryId: z.string().optional(),
    vehicleType: z.string().optional(),
    zone: z.string().optional(),
    distance: z.number().min(0).optional(),
    distanceKm: z.number().min(0).optional(),
    is10Hour: z.boolean().optional(),
    extraHours: z.number().min(0).optional(),
    isRoundTrip: z.boolean().optional(),
    nights: z.number().int().min(0).optional(),
    days: z.number().int().min(1).optional(),
    extraDays: z.number().int().min(0).optional(),
    direction: z.string().optional(),
    isLateNight: z.boolean().optional(),
    routeId: z.string().optional(),
    promoCode: z.string().optional(),
    subType: z.enum(['wedding_groom', 'wedding_guest', 'event']).optional(),
    pickupLocation: z.string().optional(),
    dropoffLocation: z.string().optional(),
    isInsideDhaka: z.boolean().optional(),
    decorationTier: z.enum(['none', 'standard', 'premium']).optional(),
    rows: z.array(z.object({
        category: z.string().min(1),
        quantity: z.number().int().min(1)
    }).passthrough()).optional(),
    vehicleRows: z.array(z.object({
        category: z.string().min(1),
        quantity: z.number().int().min(1)
    }).passthrough()).optional(),
}).passthrough();

// Staff 3-Case Fleet Registration Schema
const staffVehicleSchema = z.object({
    name: z.string().min(2).max(120),
    category: z.string().min(2).max(80),
    vehicleType: z.enum(['car', 'ambulance']).optional(),
    model: z.string().optional(),
    year: z.union([z.string(), z.number()]).transform(v => String(v)).optional(),
    color: z.string().optional(),
    registration: z.string().min(2).max(80).optional(),
    seats: z.number().int().min(1).max(50).optional(),
    bags: z.number().int().min(0).max(50).optional(),
    hasAc: z.boolean().optional(),
    baseRate: z.number().min(0).optional(),
    serviceTags: z.union([z.array(z.string()), z.string()]).optional(),
    equipmentChecklist: z.union([z.array(z.string()), z.string()]).optional(),
    photos: z.union([z.array(z.string()), z.string()]).optional(),
    photosJson: z.string().optional(),
    documents: z.union([z.record(z.string(), z.any()), z.array(z.any()), z.string()]).optional(),
    documentsJson: z.string().optional(),
    primaryDriverId: z.string().optional(),
    primaryDriverIndex: z.number().int().min(0).optional(),
    image: z.string().optional(),
}).passthrough();

const staffDriverSchema = z.object({
    tempId: z.string().optional(),
    name: z.string().min(2).max(120),
    phone: z.string().min(5).max(40),
    emergencyPhone: z.string().optional(),
    licenseNumber: z.string().min(2).max(80),
    licensePhoto: z.string().optional(),
    licenseExpiry: z.string().optional(),
    nidNumber: z.string().optional(),
    nidFront: z.string().optional(),
    nidBack: z.string().optional(),
    photo: z.string().optional(),
    permanentAddress: z.string().optional(),
    presentAddress: z.string().optional(),
    tinNumber: z.string().optional(),
    payoutMethod: z.string().optional(),
    payoutDetails: z.union([z.record(z.string(), z.any()), z.string()]).optional(),
}).passthrough();

const staffOwnerSchema = z.object({
    ownerId: z.string().optional(),
    name: z.string().min(2).max(120),
    phone: z.string().min(5).max(40),
    altPhone: z.string().optional(),
    photo: z.string().optional(),
    permanentAddress: z.string().optional(),
    presentAddress: z.string().optional(),
    nidNumber: z.string().optional(),
    nidFront: z.string().optional(),
    nidBack: z.string().optional(),
    tinNumber: z.string().optional(),
    licenseNumber: z.string().optional(),
    licensePhoto: z.string().optional(),
    licenseExpiry: z.string().optional(),
    emergencyPhone: z.string().optional(),
    payoutMethod: z.string().optional(),
    payoutDetails: z.union([z.record(z.string(), z.any()), z.string()]).optional(),
}).passthrough();

const staffOrganizationSchema = z.object({
    name: z.string().min(2).max(150),
    address: z.string().optional(),
    ownerName: z.string().min(2).max(120),
    ownerPhoto: z.string().optional(),
    phone: z.string().min(5).max(40),
    altPhone: z.string().optional(),
    ownerPermanentAddress: z.string().optional(),
    ownerPresentAddress: z.string().optional(),
    tradeLicenseNumber: z.string().min(2).max(100),
    tradeLicensePhoto: z.string().optional(),
    tradeLicenseExpiry: z.string().optional(),
    ownerNidNumber: z.string().optional(),
    ownerNidFront: z.string().optional(),
    ownerNidBack: z.string().optional(),
    ownerTin: z.string().optional(),
    payoutMethod: z.string().optional(),
    payoutDetails: z.union([z.record(z.string(), z.any()), z.string()]).optional(),
    serviceDomain: z.enum(['car', 'ambulance', 'both']).optional(),
}).passthrough();

const staffRegisterSchema = z.object({
    registrationCase: z.enum(['case_1', 'case_2', 'case_3']),
    serviceDomain: z.enum(['car', 'ambulance', 'both']).default('car'),
    password: z.string().min(6).max(100).optional(),
    ownerId: z.string().optional(),
    owner: staffOwnerSchema.optional(),
    driver: staffDriverSchema.optional(),
    vehicle: staffVehicleSchema.optional(),
    organization: staffOrganizationSchema.optional(),
    drivers: z.array(staffDriverSchema).optional(),
    vehicles: z.array(staffVehicleSchema).optional(),
}).passthrough().superRefine((data, ctx) => {
    if (data.registrationCase === 'case_1') {
        if (!data.owner && !data.driver) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 1 requires owner/driver details', path: ['owner'] });
        }
        const licenseNum = data.owner?.licenseNumber || data.driver?.licenseNumber;
        if (!licenseNum || !String(licenseNum).trim()) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 1 requires licenseNumber on owner or driver', path: ['owner', 'licenseNumber'] });
        }
        if (!data.vehicle && !(data.vehicles && data.vehicles.length > 0)) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 1 requires vehicle details', path: ['vehicle'] });
        }
    } else if (data.registrationCase === 'case_2') {
        if (!data.owner) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 2 requires separate owner details', path: ['owner'] });
        }
        if (!data.driver) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 2 requires separate driver details', path: ['driver'] });
        }
        if (!data.vehicle && !(data.vehicles && data.vehicles.length > 0)) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 2 requires vehicle details', path: ['vehicle'] });
        }
    } else if (data.registrationCase === 'case_3') {
        if (!data.organization) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 3 requires organization details', path: ['organization'] });
        }
        if (!data.drivers || data.drivers.length === 0) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 3 requires at least 1 driver', path: ['drivers'] });
        }
        if (!data.vehicles || data.vehicles.length === 0) {
            ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Case 3 requires at least 1 vehicle', path: ['vehicles'] });
        }
    }
});

// Owner Add Vehicle Schema (supports flat vehicle fields or nested `vehicle` + optional `driver`)
const ownerAddVehicleSchema = z.object({
    name: z.string().min(2).max(120).optional(),
    category: z.string().min(2).max(80).optional(),
    vehicleType: z.enum(['car', 'ambulance']).default('car'),
    registration: z.string().min(2).max(80).optional(),
    model: z.string().optional(),
    year: z.union([z.string(), z.number()]).transform(v => String(v)).optional(),
    color: z.string().optional(),
    seats: z.union([z.number(), z.string()]).transform(v => Number(v)).pipe(z.number().int().min(1).max(50)).optional(),
    bags: z.union([z.number(), z.string()]).transform(v => Number(v)).pipe(z.number().int().min(0).max(50)).optional(),
    hasAc: z.boolean().optional(),
    baseRate: z.union([z.number(), z.string()]).transform(v => Number(v)).pipe(z.number().min(0)).optional(),
    serviceTags: z.union([z.array(z.string()), z.string()]).optional(),
    equipmentChecklist: z.union([z.array(z.string()), z.string()]).optional(),
    photos: z.union([z.array(z.string()), z.string()]).optional(),
    photosJson: z.string().optional(),
    documents: z.union([z.record(z.string(), z.any()), z.array(z.any()), z.string()]).optional(),
    documentsJson: z.string().optional(),
    primaryDriverId: z.string().optional(),
    image: z.string().optional(),
    registrationCase: z.enum(['case_1', 'case_2', 'case_3']).optional(),
    vehicle: staffVehicleSchema.optional(),
    driver: staffDriverSchema.optional(),
}).passthrough().superRefine((data, ctx) => {
    const v = data.vehicle || data;
    if (!v.name || String(v.name).trim().length < 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Vehicle name is required', path: ['name'] });
    }
    if (!v.category || String(v.category).trim().length < 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Vehicle category is required', path: ['category'] });
    }
});

// Inventory Schemas
const createCarSchema = z.object({
    id: z.string().optional(),
    name: z.string().min(2).max(100),
    category: z.string().min(2).max(50),
    image: z.string().optional(),
    seats: z.number().int().min(1).max(50).optional(),
    bags: z.number().int().optional(),
    hasAc: z.boolean().optional(),
    serviceTags: z.union([z.array(z.string()), z.string()]).optional(),
    baseRate: z.number().min(0),
    isActive: z.union([z.boolean(), z.number()]).transform(v => Boolean(v)).optional(),
    ownerId: z.string().nullable().optional(),
    registration: z.string().optional(),
    organizationId: z.string().nullable().optional(),
    vehicleType: z.enum(['car', 'ambulance']).optional(),
    registrationCase: z.enum(['case_1', 'case_2', 'case_3']).optional(),
    primaryDriverId: z.string().nullable().optional(),
    approvalStatus: z.enum(['approved', 'pending', 'rejected']).optional(),
    model: z.string().optional(),
    year: z.union([z.string(), z.number()]).transform(v => String(v)).optional(),
    color: z.string().optional(),
    equipmentChecklist: z.union([z.array(z.string()), z.string()]).optional(),
    photos: z.union([z.array(z.string()), z.string()]).optional(),
    photosJson: z.string().optional(),
    documents: z.union([z.record(z.string(), z.any()), z.array(z.any()), z.string()]).optional(),
    documentsJson: z.string().optional(),
});

const updateCarSchema = createCarSchema.partial();

const approveVehicleSchema = z.object({
    approvalStatus: z.enum(['approved', 'rejected', 'pending']),
    category: z.string().min(2).max(80).optional(),
    baseRate: z.number().min(0).max(1000000).optional(),
    approvePrimaryDriver: z.boolean().optional(),
});

const approveDriverSchema = z.object({
    approvalStatus: z.enum(['approved', 'rejected', 'pending']),
});

const approveOrganizationSchema = z.object({
    approvalStatus: z.enum(['approved', 'rejected', 'pending']),
    cascade: z.boolean().optional(),
});

module.exports = {
    validate,
    loginSchema,
    registerSchema,
    createBookingSchema,
    updateBookingStatusSchema,
    quoteBookingSchema,
    assignBookingSchema,
    swapDriverSchema,
    confirmQuoteSchema,
    calculatePricingSchema,
    staffRegisterSchema,
    ownerAddVehicleSchema,
    approveVehicleSchema,
    approveDriverSchema,
    approveOrganizationSchema,
    createCarSchema,
    updateCarSchema
};
