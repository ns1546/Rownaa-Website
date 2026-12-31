const db = require('../../config/db');

function safeParseJson(val, fallback) {
    if (!val) return fallback;
    if (typeof val !== 'string') return val;
    try {
        return JSON.parse(val);
    } catch (_) {
        return fallback;
    }
}

function stripDataUriFromDocs(docs) {
    if (!docs || typeof docs !== 'object' || Array.isArray(docs)) return {};
    const out = {};
    for (const [k, v] of Object.entries(docs)) {
        if (typeof v === 'string' && v.startsWith('data:')) {
            out[k] = null;
            out[`${k}Present`] = true;
        } else if (v && typeof v === 'object' && !Array.isArray(v)) {
            out[k] = stripDataUriFromDocs(v);
        } else {
            out[k] = v;
        }
    }
    return out;
}

function isMediaProxyUrl(val) {
    return typeof val === 'string' && /^\/api\/media\//i.test(val.trim());
}

function mergePhotosPreservingBlobs(existingPhotos, incomingPhotos, existingMainImage) {
    return incomingPhotos.map((item) => {
        if (isMediaProxyUrl(item)) {
            const match = item.trim().match(/^\/api\/media\/vehicle-photo\/[^/]+\/(main|\d+)$/i);
            if (match) {
                const slot = match[1].toLowerCase();
                if (slot === 'main') {
                    return existingMainImage || item;
                }
                const idx = Number(slot);
                return (Array.isArray(existingPhotos) && existingPhotos[idx]) ? existingPhotos[idx] : item;
            }
        }
        return item;
    });
}

function mergeDocumentsPreservingBlobs(existingDocs, incomingDocs) {
    const existingObj = (existingDocs && typeof existingDocs === 'object' && !Array.isArray(existingDocs))
        ? existingDocs
        : {};
    const out = { ...existingObj };
    for (const [k, v] of Object.entries(incomingDocs)) {
        if (k.endsWith('Present') && typeof v === 'boolean') {
            continue;
        }
        if (v && typeof v === 'object' && !Array.isArray(v)) {
            out[k] = mergeDocumentsPreservingBlobs(existingObj[k], v);
        } else if ((v === null || v === '' || v === undefined) && typeof existingObj[k] === 'string' && existingObj[k].startsWith('data:')) {
            out[k] = existingObj[k];
        } else {
            out[k] = v;
        }
    }
    return out;
}

function formatInventoryRow(r, { lightweight = false } = {}) {
    if (!r) return null;
    const rawPhotos = safeParseJson(r.photosJson, []);
    const rawDocs = safeParseJson(r.documentsJson, {});
    const safeImage = (lightweight && typeof r.image === 'string' && r.image.startsWith('data:image/'))
        ? `/api/media/vehicle-photo/${encodeURIComponent(r.id)}/main`
        : r.image;
    const safePhotos = (lightweight && Array.isArray(rawPhotos))
        ? rawPhotos.map((p, idx) => (typeof p === 'string' && p.startsWith('data:image/'))
            ? `/api/media/vehicle-photo/${encodeURIComponent(r.id)}/${idx}`
            : p)
        : rawPhotos;
    const safeDocs = lightweight ? stripDataUriFromDocs(rawDocs) : rawDocs;
    const out = {
        ...r,
        image: safeImage,
        ...(lightweight ? { photosJson: null, documentsJson: null } : {}),
        hasAc: Boolean(r.hasAc),
        isActive: Boolean(r.isActive),
        approvalStatus: r.approvalStatus || 'approved',
        vehicleType: r.vehicleType || 'car',
        registrationCase: r.registrationCase || 'case_3',
        serviceTags: r.serviceTags
            ? (r.serviceTags.startsWith('[') ? safeParseJson(r.serviceTags, []) : r.serviceTags.split(',').map(s => s.trim()).filter(Boolean))
            : [],
        equipmentChecklist: safeParseJson(r.equipmentChecklist, []),
        photos: safePhotos,
        documents: safeDocs
    };
    if (lightweight) {
        for (const k of ['ownerNidBack', 'ownerNidFront', 'ownerPhoto', 'tradeLicensePhoto', 'driverPhoto', 'driverLicensePhoto']) {
            const pKey = `${k}Present`;
            if (typeof out[k] === 'string' && out[k].startsWith('data:')) {
                out[pKey] = true;
                out[k] = null;
            } else if (out[pKey] !== undefined) {
                if (Number(out[pKey]) === 1 || out[pKey] === true) {
                    out[pKey] = true;
                } else {
                    delete out[pKey];
                }
            }
        }
    }
    return out;
}

class InventoryRepository {
    async findAll({ includeDeleted = false, ownerId, category, search, zone, serviceTag, sortBy, sortOrder, approvalStatus = 'approved', vehicleType }) {
        let sql = `SELECT id, name, category, seats, bags, hasAc, serviceTags, baseRate, isActive,
                          ownerId, registration, createdAt, deletedAt, lat, lng, currentZone,
                          organizationId, vehicleType, registrationCase, primaryDriverId, approvalStatus,
                          adminCategoryOverride, model, year, color, equipmentChecklist,
                          photosJson, documentsJson,
                          ownerName, ownerPhone, ownerPermanentAddress, ownerPresentAddress,
                          ownerNidNumber, ownerTin, payoutMethod, payoutDetailsJson,
                          registeredByAdminId, deletedBy, categoryId, kycCompleted, isFlashProfile,
                          CASE WHEN image LIKE 'data:image/%' THEN '/api/media/vehicle-photo/' || id || '/main' ELSE image END AS image,
                          CASE WHEN ownerPhoto LIKE 'data:%' THEN NULL ELSE ownerPhoto END AS ownerPhoto,
                          CASE WHEN ownerPhoto LIKE 'data:%' THEN 1 ELSE 0 END AS ownerPhotoPresent,
                          CASE WHEN ownerNidFront LIKE 'data:%' THEN NULL ELSE ownerNidFront END AS ownerNidFront,
                          CASE WHEN ownerNidFront LIKE 'data:%' THEN 1 ELSE 0 END AS ownerNidFrontPresent,
                          CASE WHEN ownerNidBack LIKE 'data:%' THEN NULL ELSE ownerNidBack END AS ownerNidBack,
                          CASE WHEN ownerNidBack LIKE 'data:%' THEN 1 ELSE 0 END AS ownerNidBackPresent
                   FROM inventory WHERE 1=1`;
        const params = [];

        if (includeDeleted === 'only') {
            sql += ' AND deletedAt IS NOT NULL';
        } else if (!includeDeleted) {
            sql += ' AND deletedAt IS NULL';
        }

        if (approvalStatus && approvalStatus !== 'all') {
            if (approvalStatus === 'approved') {
                sql += " AND (approvalStatus = 'approved' OR approvalStatus IS NULL) AND COALESCE(kycCompleted, 1) = 1";
            } else {
                sql += ' AND approvalStatus = ?';
                params.push(approvalStatus);
            }
        }

        if (vehicleType) {
            sql += ' AND vehicleType = ?';
            params.push(vehicleType);
        }

        if (ownerId) {
            sql += ' AND ownerId = ?';
            params.push(ownerId);
        }
        if (category) {
            sql += ' AND category LIKE ?';
            params.push(`%${category}%`);
        }
        if (zone) {
            sql += ' AND (currentZone LIKE ? OR registration LIKE ? OR currentZone IS NULL)';
            params.push(`%${zone}%`, `%${zone}%`);
        }
        if (serviceTag) {
            sql += ' AND serviceTags LIKE ?';
            params.push(`%${serviceTag}%`);
        }
        if (search) {
            sql += ' AND (name LIKE ? OR category LIKE ? OR registration LIKE ? OR CAST(seats AS TEXT) LIKE ?)';
            params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
        }

        const dir = String(sortOrder || 'asc').toLowerCase() === 'desc' ? 'DESC' : 'ASC';
        if (sortBy === 'baseRate' || sortBy === 'price') {
            sql += ` ORDER BY baseRate ${dir}, name ASC`;
        } else if (sortBy === 'seats') {
            sql += ` ORDER BY seats ${dir}, name ASC`;
        } else {
            sql += ' ORDER BY name ASC';
        }

        const rows = await db.queryAll(sql, params);
        return rows.map(r => formatInventoryRow(r, { lightweight: true }));
    }

    async findById(id) {
        const r = await db.queryOne('SELECT * FROM inventory WHERE id = ?', [id]);
        return formatInventoryRow(r);
    }

    async create(car) {
        const serviceTagsStr = Array.isArray(car.serviceTags) ? JSON.stringify(car.serviceTags) : (car.serviceTags || '');
        const equipmentStr = Array.isArray(car.equipmentChecklist) ? JSON.stringify(car.equipmentChecklist) : (car.equipmentChecklist || null);
        const photosStr = car.photosJson || (car.photos ? JSON.stringify(car.photos) : null);
        const docsStr = car.documentsJson || (car.documents ? JSON.stringify(car.documents) : null);

        await db.execute(
            `INSERT INTO inventory (
                id, name, category, categoryId, image, seats, bags, hasAc, serviceTags, 
                baseRate, isActive, ownerId, registration, createdAt,
                lat, lng, currentZone,
                organizationId, vehicleType, registrationCase, primaryDriverId, approvalStatus,
                model, year, color, equipmentChecklist, photosJson, documentsJson,
                kycCompleted, isFlashProfile
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                car.id,
                car.name,
                car.category,
                car.categoryId || null,
                car.image || 'assets/hero-car.png',
                car.seats || 4,
                car.bags || 2,
                car.hasAc ? 1 : 0,
                serviceTagsStr,
                car.baseRate || 2000,
                car.isActive !== false ? 1 : 0,
                car.ownerId || null,
                car.registration || 'DHAKA METRO',
                new Date().toISOString(),
                car.lat !== undefined ? car.lat : null,
                car.lng !== undefined ? car.lng : null,
                car.currentZone || null,
                car.organizationId || null,
                car.vehicleType || 'car',
                car.registrationCase || 'case_3',
                car.primaryDriverId || null,
                car.approvalStatus || 'approved',
                car.model || null,
                car.year || null,
                car.color || null,
                equipmentStr,
                photosStr,
                docsStr,
                car.kycCompleted === false || car.kycCompleted === 0 ? 0 : 1,
                car.isFlashProfile ? 1 : 0
            ]
        );
        return this.findById(car.id);
    }

    async update(id, updates) {
        const existing = await this.findById(id);
        if (!existing) return null;

        const merged = { ...existing, ...updates };
        if (updates.image !== undefined && isMediaProxyUrl(updates.image)) {
            merged.image = existing.image;
        }
        const serviceTagsStr = Array.isArray(merged.serviceTags) ? JSON.stringify(merged.serviceTags) : (merged.serviceTags || '');
        const equipmentStr = Array.isArray(merged.equipmentChecklist) ? JSON.stringify(merged.equipmentChecklist) : (merged.equipmentChecklist || null);
        const photosStr = (updates.photosJson !== undefined && updates.photosJson !== null)
            ? updates.photosJson
            : (Array.isArray(updates.photos)
                ? JSON.stringify(mergePhotosPreservingBlobs(existing.photos, updates.photos, existing.image))
                : (existing.photosJson || (existing.photos ? JSON.stringify(existing.photos) : null)));
        const docsStr = (updates.documentsJson !== undefined && updates.documentsJson !== null)
            ? updates.documentsJson
            : ((updates.documents && typeof updates.documents === 'object' && !Array.isArray(updates.documents))
                ? JSON.stringify(mergeDocumentsPreservingBlobs(existing.documents, updates.documents))
                : (existing.documentsJson || (existing.documents ? JSON.stringify(existing.documents) : null)));

        await db.execute(
            `UPDATE inventory SET
                name = ?, category = ?, categoryId = ?, image = ?, seats = ?, bags = ?,
                hasAc = ?, serviceTags = ?, baseRate = ?, isActive = ?,
                ownerId = ?, registration = ?, deletedAt = ?,
                lat = ?, lng = ?, currentZone = ?,
                approvalStatus = ?, adminCategoryOverride = ?,
                organizationId = ?, vehicleType = ?, registrationCase = ?, primaryDriverId = ?,
                model = ?, year = ?, color = ?, equipmentChecklist = ?, photosJson = ?, documentsJson = ?,
                kycCompleted = ?, isFlashProfile = ?
             WHERE id = ?`,
            [
                merged.name,
                merged.category,
                merged.categoryId || null,
                merged.image,
                merged.seats,
                merged.bags,
                merged.hasAc ? 1 : 0,
                serviceTagsStr,
                merged.baseRate,
                merged.isActive ? 1 : 0,
                merged.ownerId,
                merged.registration || 'DHAKA METRO',
                merged.deletedAt || null,
                merged.lat !== undefined ? merged.lat : null,
                merged.lng !== undefined ? merged.lng : null,
                merged.currentZone || null,
                merged.approvalStatus || 'approved',
                merged.adminCategoryOverride || null,
                merged.organizationId || null,
                merged.vehicleType || 'car',
                merged.registrationCase || 'case_3',
                merged.primaryDriverId || null,
                merged.model || null,
                merged.year || null,
                merged.color || null,
                equipmentStr,
                photosStr,
                docsStr,
                merged.kycCompleted !== undefined ? (merged.kycCompleted ? 1 : 0) : 1,
                merged.isFlashProfile !== undefined ? (merged.isFlashProfile ? 1 : 0) : 0,
                id
            ]
        );

        return this.findById(id);
    }

    async softDelete(id) {
        await db.execute('UPDATE inventory SET deletedAt = ? WHERE id = ?', [new Date().toISOString(), id]);
        return true;
    }

    async restore(id) {
        await db.execute('UPDATE inventory SET deletedAt = NULL WHERE id = ?', [id]);
        return this.findById(id);
    }

    async hardDelete(id) {
        await db.execute('DELETE FROM inventory WHERE id = ?', [id]);
        return true;
    }
}

module.exports = new InventoryRepository();
