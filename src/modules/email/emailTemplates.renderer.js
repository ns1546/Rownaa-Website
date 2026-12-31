const env = require('../../config/env');

function esc(str) {
    return String(str ?? '').replace(/[&<>'"]/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;'
    }[ch] || ch));
}

function interpolate(str, vars = {}, { escapeValues = false } = {}) {
    return String(str ?? '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
        const val = vars[key];
        if (val === undefined || val === null) return '';
        const text = String(val);
        return escapeValues ? esc(text) : text;
    });
}

function safeHref(url, fallback) {
    const raw = String(url || '').trim();
    if (!raw) return fallback;
    if (/^(https?:\/\/|\/[a-zA-Z0-9])/i.test(raw)) return raw;
    return fallback;
}

function getDefaultEmailTemplates() {
    const now = new Date().toISOString();
    return [
        {
            id: 'login_otp',
            name: 'Sign-In Security Code',
            category: 'transactional',
            designStyle: 'security_vault',
            subject: '{{code}} is your Rownaa Sign-In Code',
            preheader: 'Use your 6-digit login verification code inside the next 15 minutes.',
            badgeText: 'SIGN-IN VERIFICATION CODE',
            headline: 'Confirm Your Sign-In',
            subheadline: 'Hello {{firstName}}, here is your one-time access code for Rownaa Mobility.',
            bodyText: 'Enter this 6-digit verification code on the sign-in screen to unlock your dashboard securely. For your protection, never share this code with anyone.',
            promoCode: '',
            ctaText: 'Open Rownaa Portal',
            ctaUrl: '{{appUrl}}/login-sliding.html',
            heroImageUrl: '{{appUrl}}/assets/hero-cars-lineup.png',
            accentColor: '#d4ff00',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                footerTip: 'Triggered by a sign-in request for {{email}}. Ignore safely if you did not initiate this request.'
            }),
            updatedAt: now
        },
        {
            id: 'password_reset',
            name: 'Password Reset Verification',
            category: 'transactional',
            designStyle: 'security_vault',
            subject: 'Reset your Rownaa password — Code {{code}}',
            preheader: 'Use this 6-digit recovery code within 15 minutes to set a new password.',
            badgeText: 'PASSWORD RECOVERY VAULT',
            headline: 'Reset Your Password',
            subheadline: 'Hello {{firstName}}, we received a request to reset your password.',
            bodyText: 'Use the 6-digit recovery code below to choose a new password for your Rownaa Mobility account. All active sessions remain protected until verified.',
            promoCode: '',
            ctaText: 'Complete Password Reset',
            ctaUrl: '{{appUrl}}/login-sliding.html',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
            accentColor: '#38bdf8',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                footerTip: 'Code valid for 15 minutes. Contact {{supportEmail}} immediately if you did not request a reset.'
            }),
            updatedAt: now
        },
        {
            id: 'welcome',
            name: 'First-Time Sign-In Welcome',
            category: 'lifecycle',
            designStyle: 'editorial_pastel',
            subject: 'Welcome to Rownaa Mobility, {{firstName}}! Your journey starts here',
            preheader: 'Airport transfers, intercity rides, hourly rentals & instant digital invoices.',
            badgeText: 'WELCOME ABOARD',
            headline: 'Your Private Chauffeur Awaits',
            subheadline: 'First-ride privilege ready for {{firstName}} — verified cars, GPS tracking, zero surprises.',
            bodyText: 'Thank you for joining Rownaa Mobility. Whether you need a punctual Hazrat Shahjalal Airport pickup, a highway intercity cruiser, or an hourly executive chauffeur, our verified fleet across 64 districts is ready 24/7.',
            promoCode: 'WELCOME10',
            ctaText: 'Book First Ride',
            ctaUrl: '{{appUrl}}/customer-panel.html',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
            accentColor: '#a61c1c',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                gratitudeTitle: 'With Gratitude',
                gratitudeCopy: 'Enjoy 10% off your first Airport Transfer, Hourly Charter, or Intercity Journey across Bangladesh.',
                spotlights: [
                    {
                        tag: 'Popular Sedan · 4 Seats',
                        title: 'Toyota Premio Executive',
                        description: 'Chilled dual-zone AC, quiet cabin, and uniformed chauffeur ideal for airport arrivals and business meetings.',
                        oldPrice: '৳2,400',
                        price: '৳2,000',
                        imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Family MPV · 7 Seats',
                        title: 'Toyota Noah / Voxy AC',
                        description: 'Spacious family cabin with generous luggage room built for comfortable highway travel and weekend getaways.',
                        oldPrice: '৳3,000',
                        price: '৳2,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Executive SUV · Flagship',
                        title: 'Toyota Land Cruiser Prado',
                        description: 'Commanding road presence, diplomatic-grade comfort, and priority dispatch for VIPs and corporate hosts.',
                        oldPrice: '৳5,500',
                        price: '৳4,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
                        href: '{{appUrl}}/checkout.html'
                    }
                ]
            }),
            updatedAt: now
        },
        {
            id: 'recurring_promo',
            name: 'Periodic N-Day Retention Offer',
            category: 'marketing',
            designStyle: 'editorial_pastel',
            subject: 'Your Exclusive Rownaa Ride Offer is Waiting, {{firstName}}!',
            preheader: 'Unlock curated savings on Airport, Intercity & Chauffeur bookings across Bangladesh.',
            badgeText: 'MEMBER PRIVILEGE',
            headline: 'Save Up To 20% This Week',
            subheadline: 'Handpicked routes & executive cars waiting for your next trip.',
            bodyText: 'Travel seamlessly between Dhaka, Chattogram, Sylhet, and Cox\'s Bazar with verified chauffeurs, live GPS tracking, and transparent bKash, Nagad, or cash settlement.',
            promoCode: 'ROWNAA20',
            ctaText: 'Explore Fleet',
            ctaUrl: '{{appUrl}}/find-cars.html',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
            accentColor: '#9b1c1c',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                gratitudeTitle: 'Member Appreciation',
                gratitudeCopy: 'Redeem this curated savings code on any Airport, Hourly, or Intercity booking before the offer closes.',
                spotlights: [
                    {
                        tag: 'Executive SUV',
                        title: 'Toyota Land Cruiser Prado',
                        description: 'Flagship highway and diplomatic-class SUV with dedicated senior chauffeur and priority dispatch.',
                        oldPrice: '৳5,500',
                        price: '৳4,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Group Van · 11 Seats',
                        title: 'Toyota HiAce Super GL',
                        description: 'Executive group transport for corporate teams, weddings, airport delegations, and family tours.',
                        oldPrice: '৳4,200',
                        price: '৳3,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-hiace.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Business Sedan',
                        title: 'Toyota Premio Executive',
                        description: 'Punctual city rides and airport pickups with transparent flat fares and instant digital invoices.',
                        oldPrice: '৳2,400',
                        price: '৳2,000',
                        imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
                        href: '{{appUrl}}/checkout.html'
                    }
                ]
            }),
            updatedAt: now
        },
        {
            id: 'flash_sale',
            name: 'VIP Noir Flash Sale (Black Friday Style)',
            category: 'marketing',
            designStyle: 'noir_luxury',
            subject: 'EXCLUSIVE VIP OFFER: Extra 25% Off Rownaa Executive Rides',
            preheader: 'Limited-time Obsidian VIP privilege — redeem your priority promo code today.',
            badgeText: 'LIMITED EDITION FLASH DROP',
            headline: 'Executive Rides. Reimagined.',
            subheadline: 'Take an extra 25% off luxury chauffeurs & airport transfers.',
            bodyText: 'Step into dark-luxury chauffeur travel for Airport Transfers, Corporate Roadshows, and Intercity Highways. Lock your flat tariff instantly before the priority window closes.',
            promoCode: 'VIPFLASH25',
            ctaText: 'Claim VIP Rate',
            ctaUrl: '{{appUrl}}/checkout.html',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
            accentColor: '#d4af37',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                finePrint: 'Valid on Airport, Hourly & Intercity rides across Dhaka, Sylhet & Chattogram. Verified fleet + 24/7 dispatch included.',
                spotlights: [
                    {
                        tag: 'VIP Flagship SUV',
                        title: 'Toyota Land Cruiser Prado',
                        description: 'Diplomatic-grade cabin comfort, tinted rear privacy, and executive airport meet-and-greet.',
                        oldPrice: '৳5,500',
                        price: '৳4,125',
                        imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Business Class Sedan',
                        title: 'Toyota Premio Executive',
                        description: 'Silent ride quality for boardroom schedules, city commutes, and late-night flight arrivals.',
                        oldPrice: '৳2,400',
                        price: '৳1,800',
                        imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
                        href: '{{appUrl}}/checkout.html'
                    }
                ]
            }),
            updatedAt: now
        },
        {
            id: 'reengagement',
            name: 'Drop-Off & Incomplete Ride Recovery',
            category: 'marketing',
            designStyle: 'noir_luxury',
            subject: '{{firstName}}, your reserved ride fare is still unlocked',
            preheader: 'Complete your booking in 30 seconds with a priority discount code inside.',
            badgeText: 'YOUR ROUTE IS READY',
            headline: 'Finish Your Ride In One Tap',
            subheadline: 'We held your executive vehicle rate for you.',
            bodyText: 'Notice you paused while planning a journey? Return anytime with priority dispatch, verified driver contact details, and instant digital receipts.',
            promoCode: 'COMEBACK15',
            ctaText: 'Complete Booking Now',
            ctaUrl: '{{appUrl}}/customer-panel.html?tab=book',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
            accentColor: '#d4af37',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                finePrint: 'Apply code at checkout. Valid for single or multi-day journeys with verified Rownaa chauffeurs.',
                spotlights: [
                    {
                        tag: 'Ready to Dispatch',
                        title: 'Toyota Premio Executive',
                        description: 'Your preferred executive sedan is standing by with transparent flat pricing and GPS tracking.',
                        oldPrice: '৳2,400',
                        price: '৳2,040',
                        imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
                        href: '{{appUrl}}/customer-panel.html?tab=book'
                    },
                    {
                        tag: 'Group Comfort',
                        title: 'Toyota Noah 7-Seater',
                        description: 'Bring the entire team or family together in a clean, chilled MPV.',
                        oldPrice: '৳3,000',
                        price: '৳2,550',
                        imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
                        href: '{{appUrl}}/customer-panel.html?tab=book'
                    }
                ]
            }),
            updatedAt: now
        },
        {
            id: 'weekend_getaway',
            name: 'Weekend Intercity & Tour Showcase',
            category: 'marketing',
            designStyle: 'editorial_pastel',
            subject: 'Weekend Escape: Sylhet, Cox\'s Bazar & Bandarban Awaits',
            preheader: 'All-inclusive return tours with verified chauffeurs & spacious MPVs.',
            badgeText: 'WEEKEND TOUR EDITION',
            headline: 'Escape The City This Weekend',
            subheadline: 'Multi-day comfort with dedicated chauffeurs and highway-ready MPVs.',
            bodyText: 'Plan a stress-free family or corporate getaway to Cox\'s Bazar, Sylhet Tea Gardens, or Sajek Valley. Clear fuel, tolls, and chauffeur allowance bundled upfront.',
            promoCode: 'TOUR300',
            ctaText: 'View Tour Packages',
            ctaUrl: '{{appUrl}}/customer-panel.html?tab=book',
            heroImageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
            accentColor: '#0f766e',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                gratitudeTitle: 'Weekend Privilege',
                gratitudeCopy: 'Take ৳300 off any round-trip intercity escape or multi-day tour charter with dedicated highway chauffeur.',
                spotlights: [
                    {
                        tag: 'Best For Families · 7 Seats',
                        title: 'Toyota Noah Tour Edition',
                        description: 'Smooth highway ride for Sylhet tea estates, Sreemangal resorts, and coastal drives.',
                        oldPrice: '৳14,500',
                        price: '৳12,800',
                        imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Group Adventure · 11 Seats',
                        title: 'Toyota HiAce Super GL',
                        description: 'Ideal for corporate retreats, university tours, and extended family trips to Cox\'s Bazar.',
                        oldPrice: '৳18,000',
                        price: '৳15,900',
                        imageUrl: '{{appUrl}}/assets/real/toyota-hiace.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Luxury Hill Tour',
                        title: 'Toyota Land Cruiser Prado',
                        description: 'Effortless comfort for Bandarban, Rangamati, and private executive weekend escapes.',
                        oldPrice: '৳22,000',
                        price: '৳19,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
                        href: '{{appUrl}}/checkout.html'
                    }
                ]
            }),
            updatedAt: now
        }
    ];
}

function buildXhtmlHead(title, extraMediaCss = '') {
    return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office" lang="en">
<head>
<meta charset="UTF-8" />
<meta content="width=device-width, initial-scale=1" name="viewport" />
<meta name="x-apple-disable-message-reformatting" />
<meta http-equiv="X-UA-Compatible" content="IE=edge" />
<meta content="telephone=no" name="format-detection" />
<title>${esc(title)}</title>
<!--[if (mso 16)]><style type="text/css">a {text-decoration: none;}</style><![endif]-->
<!--[if gte mso 9]><style>sup { font-size: 100% !important; }</style><![endif]-->
<!--[if gte mso 9]><noscript><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><![endif]-->
<!--[if !mso]><!-- --><link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,600;0,700;0,800;1,500&family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap" rel="stylesheet" /><!--<![endif]-->
<style type="text/css">
u + .body img ~ div div { display:none; }
#outlook a { padding:0; }
span.MsoHyperlink, span.MsoHyperlinkFollowed { color:inherit; mso-style-priority:99; }
a.es-button { mso-style-priority:100!important; text-decoration:none!important; }
a[x-apple-data-detectors], #MessageViewBody a { color:inherit!important; text-decoration:none!important; font-size:inherit!important; font-family:inherit!important; font-weight:inherit!important; line-height:inherit!important; }
@media only screen and (max-width:600px) {
  .es-content table, .es-header table, .es-footer table, .es-content, .es-footer, .es-header,
  table.es-header-body, table.es-content-body, table.es-footer-body { width:100%!important; max-width:100%!important; min-width:0!important; }
  .es-left, .es-right, .es-adaptive table { width:100%!important; border-collapse:separate!important; float:none!important; }
  .adapt-img { width:100%!important; height:auto!important; }
  .es-m-p20b { padding-bottom:18px!important; }
  .es-m-p20r { padding-right:18px!important; }
  .es-m-p20l { padding-left:18px!important; }
  .es-m-txt-c { text-align:center!important; }
  .es-mobile-hidden { display:none!important; }
  .ee-hero-title { font-size:30px!important; line-height:36px!important; }
  .ee-otp-digits { font-size:28px!important; letter-spacing:6px!important; }
  .ee-promo-code { font-size:20px!important; letter-spacing:2px!important; word-break:break-word!important; }
  .es-menu td a { font-size:12px!important; }
  a.es-button { display:inline-block!important; font-size:14px!important; padding:12px 24px!important; }
  ${extraMediaCss}
}
</style>
</head>`;
}

function renderOrnamentDivider(lineColor = '#c9bfb2', glyphColor = '#a61c1c', glyph = '&#10022;') {
    return `
    <tr>
      <td align="center" style="padding:18px 24px 6px;">
        <table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td width="42%" style="vertical-align:middle;"><table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td style="border-bottom:1px solid ${esc(lineColor)};height:1px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
            <td width="16%" align="center" style="vertical-align:middle;font-size:16px;color:${esc(glyphColor)};line-height:1;font-family:Georgia,serif;">${glyph}</td>
            <td width="42%" style="vertical-align:middle;"><table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation"><tr><td style="border-bottom:1px solid ${esc(lineColor)};height:1px;font-size:0;line-height:0;">&nbsp;</td></tr></table></td>
          </tr>
        </table>
      </td>
    </tr>`;
}

function renderEditorialSpotlights(spotlights, vars, { isDark = false, accent = '#a61c1c', ctaUrl = '' } = {}) {
    if (!Array.isArray(spotlights) || spotlights.length === 0) return '';
    const lineColor = isDark ? '#2a2f3a' : '#d6cfc4';
    const titleColor = isDark ? '#f8fafc' : '#1f2328';
    const bodyColor = isDark ? '#a8b0bf' : '#57534e';
    const tagColor = isDark ? accent : accent;
    const oldPriceColor = isDark ? '#64748b' : '#9ca3af';
    const btnBg = isDark ? accent : accent;
    const btnTxt = isDark ? '#09090b' : '#ffffff';

    return spotlights.map((sp, idx) => {
        const spTitle = esc(interpolate(sp.title || 'Executive Vehicle', vars));
        const spTag = esc(interpolate(sp.tag || 'Verified Fleet', vars));
        const spDesc = esc(interpolate(sp.description || 'Clean AC vehicle with verified uniformed chauffeur, transparent flat tariff, and live GPS tracking.', vars));
        const oldP = esc(interpolate(sp.oldPrice || '', vars));
        const newP = esc(interpolate(sp.price || '', vars));
        const spHref = esc(safeHref(interpolate(sp.href, vars), ctaUrl));
        const spImg = esc(safeHref(interpolate(sp.imageUrl, vars), `${vars.appUrl}/assets/real/toyota-premio.jpg`));
        const imgOnRight = idx % 2 === 0;
        const leftCol = imgOnRight ? 'text' : 'img';
        const rightCol = imgOnRight ? 'img' : 'text';

        const textBlock = `
        <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:10px 4px 4px;">
              <span style="font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:10px;font-weight:800;letter-spacing:0.16em;text-transform:uppercase;color:${esc(tagColor)};">${spTag}</span>
            </td>
          </tr>
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:4px 0 8px;">
              <h2 style="Margin:0;font-family:'Playfair Display',Georgia,serif;font-size:24px;line-height:30px;font-weight:700;color:${esc(titleColor)};">${spTitle}</h2>
            </td>
          </tr>
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:0 0 12px;">
              <p style="Margin:0;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13.5px;line-height:21px;color:${esc(bodyColor)};">${spDesc}</p>
            </td>
          </tr>
          ${newP ? `
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:0 0 16px;">
              <span style="font-family:'Playfair Display',Georgia,serif;font-size:22px;font-weight:700;color:${esc(titleColor)};">${oldP ? `<s style="font-size:16px;font-weight:400;color:${esc(oldPriceColor)};margin-right:8px;">${oldP}</s>` : ''}<span style="color:${esc(tagColor)};">${newP}</span></span>
            </td>
          </tr>` : ''}
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:0 0 6px;">
              <table cellspacing="0" cellpadding="0" border="0" role="presentation" class="es-m-fw" style="border-collapse:collapse;display:inline-block;">
                <tr>
                  <td align="center" bgcolor="${esc(btnBg)}" style="border-radius:4px;background-color:${esc(btnBg)};">
                    <a href="${spHref}" target="_blank" class="es-button" style="display:inline-block;padding:11px 28px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:${esc(btnTxt)};text-decoration:none;border-radius:4px;">${isDark ? 'Reserve Now' : 'Book Now'}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>`;

        const imgBlock = `
        <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td align="center" style="padding:0;">
              <a href="${spHref}" target="_blank" style="text-decoration:none;">
                <img src="${spImg}" alt="${spTitle}" width="265" class="adapt-img" style="display:block;width:100%;max-width:265px;height:215px;object-fit:cover;border:0;border-radius:8px;" />
              </a>
            </td>
          </tr>
        </table>`;

        return `
        ${renderOrnamentDivider(lineColor, tagColor, isDark ? '&#9670;' : '&#10022;')}
        <tr>
          <td align="left" class="es-m-p20l es-m-p20r" style="padding:20px 24px 10px;">
            <!--[if mso]><table style="width:552px" cellpadding="0" cellspacing="0"><tr><td style="width:265px" valign="middle"><![endif]-->
            <table cellpadding="0" cellspacing="0" align="left" class="es-left" role="none" style="border-collapse:collapse;float:left;width:265px;">
              <tr>
                <td class="es-m-p20b" valign="middle" style="padding:0;width:265px;">
                  ${leftCol === 'text' ? textBlock : imgBlock}
                </td>
              </tr>
            </table>
            <!--[if mso]></td><td style="width:22px"></td><td style="width:265px" valign="middle"><![endif]-->
            <table cellpadding="0" cellspacing="0" align="right" class="es-right" role="none" style="border-collapse:collapse;float:right;width:265px;">
              <tr>
                <td valign="middle" style="padding:0;width:265px;">
                  ${rightCol === 'img' ? imgBlock : textBlock}
                </td>
              </tr>
            </table>
            <!--[if mso]></td></tr></table><![endif]-->
          </td>
        </tr>`;
    }).join('');
}

function renderEditorialFooter(vars, { isDark = false, unsubUrl = '' } = {}) {
    const bg = isDark ? '#0f1219' : '#faf7f2';
    const borderCol = isDark ? '#2a2f3a' : '#d6cfc4';
    const linkCol = isDark ? '#cbd5e1' : '#3d342b';
    const mutedCol = isDark ? '#64748b' : '#78716c';
    const safeUnsub = esc(unsubUrl || `${vars.appUrl}/customer-panel.html`);

    return `
    <table cellpadding="0" cellspacing="0" align="center" class="es-footer-body" role="none" style="border-collapse:collapse;background-color:${bg};width:600px;">
      <tr>
        <td align="center" style="padding:18px 28px 10px;">
          <table border="0" width="88%" cellpadding="0" cellspacing="0" role="presentation">
            <tr><td style="border-bottom:1px solid ${borderCol};height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:8px 20px;">
          <table cellpadding="0" cellspacing="0" width="100%" class="es-menu" role="presentation" style="border-collapse:collapse;">
            <tr>
              <td align="center" width="25%" style="padding:8px 4px;"><a href="${esc(vars.appUrl)}/find-cars.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${linkCol};">Browse Fleet</a></td>
              <td align="center" width="25%" style="padding:8px 4px;"><a href="${esc(vars.appUrl)}/services.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${linkCol};">Airport &amp; Tours</a></td>
              <td align="center" width="25%" style="padding:8px 4px;"><a href="${esc(vars.appUrl)}/corporate.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${linkCol};">Corporate</a></td>
              <td align="center" width="25%" style="padding:8px 4px;"><a href="${esc(vars.appUrl)}/customer-panel.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${linkCol};">My Portal</a></td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:6px 28px 14px;">
          <table border="0" width="88%" cellpadding="0" cellspacing="0" role="presentation">
            <tr><td style="border-bottom:1px solid ${borderCol};height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
          </table>
        </td>
      </tr>
      <tr>
        <td align="center" style="padding:4px 32px 26px;">
          <p style="Margin:0 0 6px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:12px;font-weight:700;color:${linkCol};letter-spacing:0.04em;">${esc(vars.brandName)} &middot; Dhaka, Bangladesh &middot; 64 Districts</p>
          <p style="Margin:0 0 10px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:11.5px;line-height:18px;color:${mutedCol};">You are receiving this message from ${esc(vars.brandName)}. Add <strong>${esc(vars.supportEmail)}</strong> to your contacts so trip updates always reach your Primary Inbox.</p>
          <p style="Margin:0;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:11.5px;color:${mutedCol};">
            <a href="${esc(vars.appUrl)}/privacy.html" target="_blank" style="color:${linkCol};text-decoration:underline;font-weight:600;">Privacy Policy</a> &nbsp;|&nbsp;
            <a href="${safeUnsub}" target="_blank" style="color:${linkCol};text-decoration:underline;font-weight:600;">Unsubscribe</a>
          </p>
        </td>
      </tr>
    </table>`;
}

function renderNoirLuxuryEmail(tpl, vars, extra) {
    const subject = interpolate(tpl.subject, vars);
    const preheader = interpolate(tpl.preheader, vars);
    const badge = interpolate(tpl.badgeText, vars);
    const headline = interpolate(tpl.headline, vars);
    const subheadline = interpolate(tpl.subheadline, vars);
    const bodyText = interpolate(tpl.bodyText, vars);
    const promoCode = interpolate(tpl.promoCode, vars).trim();
    const ctaText = interpolate(tpl.ctaText || 'Claim VIP Rate', vars);
    const ctaUrl = safeHref(interpolate(tpl.ctaUrl, vars), vars.appUrl);
    const heroImg = safeHref(interpolate(tpl.heroImageUrl, vars), `${vars.appUrl}/assets/real/toyota-prado.jpg`);
    const accent = /^#[0-9a-f]{3,8}$/i.test(tpl.accentColor || '') ? tpl.accentColor : '#d4af37';
    const finePrint = interpolate(extra.finePrint || 'Valid on Airport, Hourly & Intercity rides across Bangladesh.', vars);
    const unsubUrl = safeHref(vars.unsubscribeUrl, `${vars.appUrl}/customer-panel.html`);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const logoUrl = `${vars.appUrl}/assets/rownaa-logo.png`;

    const defaultSpotlights = [
        {
            tag: 'VIP Flagship SUV',
            title: 'Toyota Land Cruiser Prado',
            description: 'Diplomatic-grade cabin comfort, tinted rear privacy, and executive airport meet-and-greet.',
            oldPrice: '৳5,500',
            price: '৳4,125',
            imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Business Class Sedan',
            title: 'Toyota Premio Executive',
            description: 'Silent ride quality for boardroom schedules, city commutes, and late-night flight arrivals.',
            oldPrice: '৳2,400',
            price: '৳1,800',
            imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
            href: '{{appUrl}}/checkout.html'
        }
    ];
    const spotlights = Array.isArray(extra.spotlights) && extra.spotlights.length ? extra.spotlights : defaultSpotlights;

    const html = `${buildXhtmlHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:'Plus Jakarta Sans',Arial,sans-serif;padding:0;Margin:0;background-color:#e9e6e0;">
<div dir="ltr" style="background-color:#e9e6e0;padding:18px 0;">
<table width="100%" cellspacing="0" cellpadding="0" role="none" style="border-collapse:collapse;width:100%;background-color:#e9e6e0;">
<tr><td align="center" style="padding:0;">

  <!-- Hidden Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>

  <!-- Preheader Strip -->
  <table cellspacing="0" cellpadding="0" align="center" class="es-header-body" role="none" style="border-collapse:collapse;background-color:#0b0d12;width:600px;">
    <tr>
      <td style="padding:10px 24px;border-bottom:1px solid #1e2330;">
        <table width="100%" cellspacing="0" cellpadding="0" role="presentation">
          <tr>
            <td align="left" style="font-size:11px;color:#94a3b8;letter-spacing:0.06em;">${esc(preheader.slice(0, 60))}</td>
            <td align="right" class="es-mobile-hidden" style="font-size:11px;white-space:nowrap;"><a href="${esc(viewUrl)}" target="_blank" style="color:${esc(accent)};text-decoration:underline;">View in Browser</a></td>
          </tr>
        </table>
      </td>
    </tr>
    <!-- Brand Crest Header -->
    <tr>
      <td align="center" style="padding:24px 24px 12px;">
        <a href="${esc(vars.appUrl)}" target="_blank" style="text-decoration:none;">
          <img src="${esc(logoUrl)}" alt="ROWNAA" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:contain;border:0;margin:0 auto;border-radius:12px;" />
        </a>
        <div style="margin-top:8px;font-family:'Playfair Display',Georgia,serif;font-size:13px;letter-spacing:0.28em;text-transform:uppercase;color:${esc(accent)};font-weight:700;">ROWNAA MOBILITY</div>
      </td>
    </tr>
    <!-- Editorial Nav Strip -->
    <tr>
      <td align="center" style="padding:0 40px 4px;">
        <table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="border-bottom:1px solid #2a2f3a;height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:8px 24px;">
        <table width="100%" cellspacing="0" cellpadding="0" class="es-menu" role="presentation">
          <tr>
            <td align="center" width="33.33%"><a href="${esc(vars.appUrl)}/find-cars.html" target="_blank" style="text-decoration:none;font-size:11.5px;font-weight:700;letter-spacing:0.14em;color:#e2e8f0;text-transform:uppercase;">Executive Fleet</a></td>
            <td align="center" width="33.33%"><a href="${esc(vars.appUrl)}/services.html" target="_blank" style="text-decoration:none;font-size:11.5px;font-weight:700;letter-spacing:0.14em;color:${esc(accent)};text-transform:uppercase;">VIP Offers</a></td>
            <td align="center" width="33.33%"><a href="${esc(vars.appUrl)}/corporate.html" target="_blank" style="text-decoration:none;font-size:11.5px;font-weight:700;letter-spacing:0.14em;color:#e2e8f0;text-transform:uppercase;">Corporate</a></td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:4px 40px 16px;">
        <table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="border-bottom:1px solid #2a2f3a;height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
  </table>

  <!-- Obsidian Hero Showcase -->
  <table cellspacing="0" cellpadding="0" align="center" class="es-content-body" role="none" style="border-collapse:collapse;background-color:#0b0d12;width:600px;">
    <tr>
      <td align="center" style="padding:0 24px 10px;">
        <a href="${esc(ctaUrl)}" target="_blank">
          <img src="${esc(heroImg)}" alt="Rownaa Executive Fleet" width="552" class="adapt-img" style="display:block;width:100%;max-width:552px;height:270px;object-fit:cover;border:1px solid #2a2f3a;border-radius:10px;" />
        </a>
      </td>
    </tr>
    <tr>
      <td align="center" class="es-m-p20l es-m-p20r" style="padding:20px 38px 6px;">
        ${badge ? `<p style="Margin:0 0 10px;font-size:11px;letter-spacing:0.24em;color:${esc(accent)};font-weight:800;text-transform:uppercase;">${esc(badge)}</p>` : ''}
        <table border="0" width="32%" cellpadding="0" cellspacing="0" role="presentation"><tr><td style="border-bottom:2px solid ${esc(accent)};height:2px;font-size:0;line-height:0;">&nbsp;</td></tr></table>
        <h1 class="ee-hero-title" style="Margin:18px 0 10px;font-family:'Playfair Display',Georgia,serif;font-size:40px;line-height:46px;font-weight:700;color:#ffffff;">${esc(headline)}</h1>
        ${subheadline ? `<p style="Margin:0 0 14px;font-size:14.5px;line-height:22px;color:${esc(accent)};font-weight:600;letter-spacing:0.04em;">${esc(subheadline)}</p>` : ''}
        <p style="Margin:0 0 22px;font-size:14.5px;line-height:23px;color:#b6becd;">${esc(bodyText)}</p>
      </td>
    </tr>
    ${promoCode ? `
    <tr>
      <td align="center" style="padding:0 36px 24px;">
        <table cellspacing="0" cellpadding="0" width="100%" role="presentation" style="border-collapse:separate;border:2px solid ${esc(accent)};background:#141824;border-radius:8px;">
          <tr>
            <td align="center" style="padding:16px 20px;">
              <span style="display:block;font-size:10.5px;color:#94a3b8;letter-spacing:0.2em;text-transform:uppercase;font-weight:700;">Exclusive Promo Code</span>
              <span class="ee-promo-code" style="display:block;font-size:24px;font-weight:800;color:#ffffff;letter-spacing:0.18em;font-family:'Courier New',monospace;margin-top:4px;">${esc(promoCode)}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>` : ''}
    <tr>
      <td align="center" style="padding:0 24px 22px;">
        <table cellspacing="0" cellpadding="0" border="0" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td align="center" bgcolor="${esc(accent)}" style="border-radius:4px;background-color:${esc(accent)};">
              <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="display:inline-block;padding:15px 40px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:14px;font-weight:800;letter-spacing:0.12em;text-transform:uppercase;color:#09090b;text-decoration:none;border-radius:4px;">${esc(ctaText)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    ${renderEditorialSpotlights(spotlights, vars, { isDark: true, accent, ctaUrl })}
    <tr>
      <td align="center" style="padding:26px 32px 18px;">
        <p style="Margin:0;font-size:12.5px;line-height:20px;color:#828c9f;">${esc(finePrint)}</p>
      </td>
    </tr>
  </table>

  ${renderEditorialFooter(vars, { isDark: true, unsubUrl })}

</td></tr></table>
</div></body></html>`;

    const text = `${headline}\n${subheadline}\n\n${bodyText}${promoCode ? `\n\nPromo Code: ${promoCode}` : ''}\n${ctaText}: ${ctaUrl}\n\nUnsubscribe: ${unsubUrl}`;
    return { subject, html, text };
}

function renderSecurityVaultEmail(tpl, vars, extra) {
    const subject = interpolate(tpl.subject, vars);
    const preheader = interpolate(tpl.preheader, vars);
    const badge = interpolate(tpl.badgeText || 'SECURITY VERIFICATION', vars);
    const headline = interpolate(tpl.headline, vars);
    const subheadline = interpolate(tpl.subheadline, vars);
    const bodyText = interpolate(tpl.bodyText, vars);
    const code = interpolate(vars.code || '------', vars);
    const ctaText = interpolate(tpl.ctaText || 'Open Portal', vars);
    const ctaUrl = safeHref(interpolate(tpl.ctaUrl, vars), vars.appUrl);
    const accent = /^#[0-9a-f]{3,8}$/i.test(tpl.accentColor || '') ? tpl.accentColor : '#d4ff00';
    const footerTip = interpolate(extra.footerTip || 'This code expires in 15 minutes.', vars);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const logoUrl = `${vars.appUrl}/assets/rownaa-logo.png`;

    const html = `${buildXhtmlHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:'Plus Jakarta Sans',Arial,sans-serif;padding:0;Margin:0;background-color:#f2f4f7;">
<div dir="ltr" style="background-color:#f2f4f7;padding:24px 0;">
<table width="100%" cellspacing="0" cellpadding="0" role="none" style="border-collapse:collapse;width:100%;background-color:#f2f4f7;">
<tr><td align="center" style="padding:0 12px;">

  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>

  <table cellspacing="0" cellpadding="0" align="center" class="es-header-body" role="none" style="border-collapse:collapse;background-color:#0b0d12;border-radius:14px 14px 0 0;width:600px;">
    <tr>
      <td style="padding:20px 28px;">
        <table width="100%" cellspacing="0" cellpadding="0" role="presentation">
          <tr>
            <td align="left" style="vertical-align:middle;">
              <img src="${esc(logoUrl)}" alt="ROWNAA" width="38" height="38" style="display:inline-block;vertical-align:middle;width:38px;height:38px;object-fit:contain;border:0;border-radius:8px;margin-right:10px;" />
              <span style="display:inline-block;vertical-align:middle;font-family:'Playfair Display',Georgia,serif;font-size:17px;font-weight:700;color:#ffffff;letter-spacing:0.12em;">ROWNAA</span>
            </td>
            <td align="right" style="vertical-align:middle;font-size:11.5px;">
              <a href="${esc(viewUrl)}" target="_blank" style="color:#94a3b8;text-decoration:underline;">View in Browser</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:6px 28px 26px;">
        <span style="display:inline-block;padding:4px 12px;border-radius:999px;border:1px solid ${esc(accent)};color:${esc(accent)};font-size:10px;font-weight:800;letter-spacing:0.18em;text-transform:uppercase;">${esc(badge)}</span>
        <h1 style="Margin:14px 0 6px;font-family:'Playfair Display',Georgia,serif;font-size:30px;line-height:36px;font-weight:700;color:#ffffff;">${esc(headline)}</h1>
        <p style="Margin:0;font-size:14px;line-height:21px;color:#cbd5e1;">${esc(subheadline)}</p>
      </td>
    </tr>
  </table>

  <table cellspacing="0" cellpadding="0" align="center" class="es-content-body" role="none" style="border-collapse:collapse;background-color:#ffffff;width:600px;">
    <tr>
      <td align="center" style="padding:30px 32px 14px;">
        <p style="Margin:0;font-size:14.5px;line-height:24px;color:#334155;">${esc(bodyText)}</p>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:10px 32px 24px;">
        <table width="100%" cellspacing="0" cellpadding="0" role="presentation" style="border-collapse:separate;background:#0f172a;border:2px solid ${esc(accent)};border-radius:12px;">
          <tr>
            <td align="center" style="padding:22px 16px;">
              <span style="display:block;font-size:10.5px;font-weight:700;letter-spacing:0.2em;color:#94a3b8;text-transform:uppercase;margin-bottom:8px;">One-Time 6-Digit Verification Code</span>
              <span class="ee-otp-digits" style="display:inline-block;font-family:'Courier New',monospace;font-size:40px;font-weight:900;letter-spacing:10px;color:${esc(accent)};">${esc(code)}</span>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:0 32px 28px;">
        <table cellspacing="0" cellpadding="0" border="0" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td align="center" bgcolor="#0b0d12" style="border-radius:6px;background-color:#0b0d12;">
              <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="display:inline-block;padding:13px 34px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13.5px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#ffffff;text-decoration:none;border-radius:6px;">${esc(ctaText)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

  <table cellspacing="0" cellpadding="0" align="center" class="es-footer-body" role="none" style="border-collapse:collapse;background-color:#f8fafc;border-radius:0 0 14px 14px;border-top:1px solid #e2e8f0;width:600px;">
    <tr>
      <td align="center" style="padding:18px 30px;">
        <p style="Margin:0 0 6px;font-size:12px;line-height:18px;color:#475569;">${esc(footerTip)}</p>
        <p style="Margin:0;font-size:11.5px;color:#94a3b8;">${esc(vars.brandName)} Security Desk &middot; Automated verification message</p>
      </td>
    </tr>
  </table>

</td></tr></table>
</div></body></html>`;

    const text = `${headline}\n${subheadline}\n\nYour 6-digit code: ${code}\n\n${bodyText}\n${footerTip}\nOpen portal: ${ctaUrl}`;
    return { subject, html, text };
}

function renderEditorialPastelEmail(tpl, vars, extra) {
    const subject = interpolate(tpl.subject, vars);
    const preheader = interpolate(tpl.preheader, vars);
    const badge = interpolate(tpl.badgeText, vars);
    const headline = interpolate(tpl.headline, vars);
    const subheadline = interpolate(tpl.subheadline, vars);
    const bodyText = interpolate(tpl.bodyText, vars);
    const promoCode = interpolate(tpl.promoCode, vars).trim();
    const ctaText = interpolate(tpl.ctaText || 'Book Now', vars);
    const ctaUrl = safeHref(interpolate(tpl.ctaUrl, vars), vars.appUrl);
    const heroImg = safeHref(interpolate(tpl.heroImageUrl, vars), `${vars.appUrl}/assets/real/toyota-prado.jpg`);
    const rawAccent = /^#[0-9a-f]{3,8}$/i.test(tpl.accentColor || '') ? tpl.accentColor : '#a61c1c';
    const accent = ['#d4ff00', '#f6e070', '#ff74c7'].includes(rawAccent.toLowerCase()) ? '#a61c1c' : rawAccent;
    const unsubUrl = safeHref(vars.unsubscribeUrl, `${vars.appUrl}/customer-panel.html`);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const logoUrl = `${vars.appUrl}/assets/rownaa-logo.png`;
    const gratitudeTitle = interpolate(extra.gratitudeTitle || 'With Gratitude', vars);
    const gratitudeCopy = interpolate(extra.gratitudeCopy || 'Enjoy priority savings on your next Airport Transfer, Hourly Charter, or Intercity Journey with Rownaa.', vars);
    const gratitudeImg = `${vars.appUrl}/assets/rownaa-earn-driver.jpg`;

    const defaultSpotlights = [
        {
            tag: 'Popular Sedan · 4 Seats',
            title: 'Toyota Premio Executive',
            description: 'Chilled dual-zone AC, quiet cabin, and uniformed chauffeur ideal for airport arrivals and business meetings.',
            oldPrice: '৳2,400',
            price: '৳2,000',
            imageUrl: '{{appUrl}}/assets/real/toyota-premio.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Family MPV · 7 Seats',
            title: 'Toyota Noah / Voxy AC',
            description: 'Spacious family cabin with generous luggage room built for comfortable highway travel and weekend getaways.',
            oldPrice: '৳3,000',
            price: '৳2,500',
            imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Executive SUV · Flagship',
            title: 'Toyota Land Cruiser Prado',
            description: 'Commanding road presence, diplomatic-grade comfort, and priority dispatch for VIPs and corporate hosts.',
            oldPrice: '৳5,500',
            price: '৳4,500',
            imageUrl: '{{appUrl}}/assets/real/toyota-prado.jpg',
            href: '{{appUrl}}/checkout.html'
        }
    ];
    const spotlights = Array.isArray(extra.spotlights) && extra.spotlights.length ? extra.spotlights : defaultSpotlights;

    const html = `${buildXhtmlHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:'Plus Jakarta Sans',Arial,sans-serif;padding:0;Margin:0;background-color:#ede9e2;">
<div dir="ltr" style="background-color:#ede9e2;padding:18px 0;">
<table width="100%" cellspacing="0" cellpadding="0" role="none" style="border-collapse:collapse;width:100%;background-color:#ede9e2;">
<tr><td align="center" style="padding:0;">

  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>

  <!-- Editorial Header (Centered Crest + Rules + 3-Item Nav Strip, Stripo-Inspired) -->
  <table bgcolor="#ffffff" align="center" cellpadding="0" cellspacing="0" class="es-header-body" role="none" style="border-collapse:collapse;background-color:#ffffff;width:600px;">
    <tr>
      <td style="padding:9px 24px;background-color:#faf7f2;border-bottom:1px solid #ebe4d8;">
        <table width="100%" cellspacing="0" cellpadding="0" role="presentation">
          <tr>
            <td align="left" style="font-size:11px;color:#78716c;">${esc(preheader.slice(0, 62))}</td>
            <td align="right" class="es-mobile-hidden" style="font-size:11px;white-space:nowrap;"><a href="${esc(viewUrl)}" target="_blank" style="color:#57534e;text-decoration:underline;">View in Browser</a></td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:24px 20px 10px;">
        <a href="${esc(vars.appUrl)}" target="_blank" style="text-decoration:none;">
          <img src="${esc(logoUrl)}" alt="ROWNAA" width="72" height="72" style="display:block;width:72px;height:72px;object-fit:contain;border:0;margin:0 auto;border-radius:14px;" />
        </a>
        <div style="margin-top:8px;font-family:'Playfair Display',Georgia,serif;font-size:14px;font-weight:700;letter-spacing:0.26em;text-transform:uppercase;color:#1f2328;">ROWNAA MOBILITY</div>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:8px 0 4px;">
        <table border="0" width="66%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="border-bottom:2px solid #2f2a24;height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:6px 60px;">
        <table width="100%" cellspacing="0" cellpadding="0" class="es-menu" role="presentation">
          <tr>
            <td align="center" width="33.33%" style="padding:4px 6px;"><a href="${esc(vars.appUrl)}/find-cars.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.12em;color:#2f2a24;text-transform:uppercase;">Fleet</a></td>
            <td align="center" width="33.33%" style="padding:4px 6px;"><a href="${esc(vars.appUrl)}/services.html" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13px;font-weight:700;letter-spacing:0.12em;color:#2f2a24;text-transform:uppercase;">Services</a></td>
            <td align="center" width="33.33%" style="padding:4px 6px;"><a href="${esc(ctaUrl)}" target="_blank" style="text-decoration:none;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13px;font-weight:800;letter-spacing:0.12em;color:${esc(accent)};text-transform:uppercase;">Offers!</a></td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td align="center" style="padding:4px 0 18px;">
        <table border="0" width="66%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="border-bottom:2px solid #2f2a24;height:1px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
      </td>
    </tr>
  </table>

  <!-- Magazine Hero Banner -->
  <table bgcolor="#f7efe2" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="border-collapse:collapse;background-color:#f7efe2;width:600px;">
    <tr>
      <td align="center" style="padding:20px 24px 0;">
        <a href="${esc(ctaUrl)}" target="_blank">
          <img src="${esc(heroImg)}" alt="Rownaa Mobility Fleet" width="552" class="adapt-img" style="display:block;width:100%;max-width:552px;height:265px;object-fit:cover;border:0;border-radius:10px;" />
        </a>
      </td>
    </tr>
    <tr>
      <td align="center" class="es-m-p20l es-m-p20r" style="padding:24px 44px 30px;">
        ${badge ? `<p style="Margin:0 0 10px;font-size:11px;font-weight:800;letter-spacing:0.22em;color:${esc(accent)};text-transform:uppercase;">${esc(badge)}</p>` : ''}
        <table border="0" width="34%" cellpadding="0" cellspacing="0" role="presentation">
          <tr><td style="border-bottom:2px solid #3d342b;height:2px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
        <h1 class="ee-hero-title" style="Margin:18px 0 10px;font-family:'Playfair Display',Georgia,serif;font-size:40px;line-height:46px;font-weight:700;color:#1f2328;">${esc(headline)}</h1>
        ${subheadline ? `<p style="Margin:0 0 12px;font-family:'Playfair Display',Georgia,serif;font-style:italic;font-size:17px;line-height:25px;color:#4a4036;">${esc(subheadline)}</p>` : ''}
        <table border="0" width="34%" cellpadding="0" cellspacing="0" role="presentation" style="margin-bottom:14px;">
          <tr><td style="border-bottom:2px solid #3d342b;height:2px;font-size:0;line-height:0;">&nbsp;</td></tr>
        </table>
        <p style="Margin:0 0 22px;font-size:14.5px;line-height:23px;color:#57534e;">${esc(bodyText)}</p>
        <table cellspacing="0" cellpadding="0" border="0" role="presentation" style="border-collapse:collapse;">
          <tr>
            <td align="center" bgcolor="${esc(accent)}" style="border-radius:5px;background-color:${esc(accent)};">
              <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="display:inline-block;padding:15px 38px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:14px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ffffff;text-decoration:none;border-radius:5px;">${esc(ctaText)}</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

  <!-- Alternating 2-Column Editorial Fleet Showcases -->
  <table bgcolor="#ffffff" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="border-collapse:collapse;background-color:#ffffff;width:600px;">
    ${renderEditorialSpotlights(spotlights, vars, { isDark: false, accent, ctaUrl })}
    <tr><td height="18" style="font-size:0;line-height:0;">&nbsp;</td></tr>
  </table>

  <!-- Warm Champagne Gratitude / Promo Split Block (Stripo-Inspired) -->
  <table bgcolor="#F7EFE2" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="border-collapse:collapse;background-color:#F7EFE2;width:600px;">
    <tr>
      <td align="left" class="es-m-p20l es-m-p20r" style="padding:26px 24px;">
        <!--[if mso]><table style="width:552px" cellpadding="0" cellspacing="0"><tr><td style="width:255px" valign="middle"><![endif]-->
        <table cellpadding="0" cellspacing="0" align="left" class="es-left" role="none" style="border-collapse:collapse;float:left;width:255px;">
          <tr>
            <td class="es-m-p20b" align="center" style="padding:0;">
              <img src="${esc(gratitudeImg)}" alt="Rownaa Chauffeur" width="255" class="adapt-img" style="display:block;width:100%;max-width:255px;height:280px;object-fit:cover;border:0;border-radius:10px;" />
            </td>
          </tr>
        </table>
        <!--[if mso]></td><td style="width:22px"></td><td style="width:275px" valign="middle"><![endif]-->
        <table cellpadding="0" cellspacing="0" align="right" class="es-right" role="none" style="border-collapse:collapse;float:right;width:275px;">
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:10px 0 8px;">
              <h2 style="Margin:0;font-family:'Playfair Display',Georgia,serif;font-size:32px;line-height:38px;font-weight:700;color:#1f2328;">${esc(gratitudeTitle)}</h2>
            </td>
          </tr>
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:6px 0 18px;">
              <p style="Margin:0;font-size:15px;line-height:23px;color:#3d342b;">${esc(gratitudeCopy)}</p>
            </td>
          </tr>
          ${promoCode ? `
          <tr>
            <td align="center" style="padding:0 0 18px;">
              <table cellpadding="0" cellspacing="0" width="100%" bgcolor="#ffffff" role="presentation" style="border-collapse:separate;border:2px solid ${esc(accent)};background-color:#ffffff;border-radius:6px;">
                <tr>
                  <td align="center" style="padding:14px 10px;">
                    <span style="display:block;font-size:10px;font-weight:800;letter-spacing:0.18em;color:#78716c;text-transform:uppercase;">Promo Code</span>
                    <span class="ee-promo-code" style="display:block;font-family:'Courier New',monospace;font-size:21px;font-weight:800;letter-spacing:0.14em;color:#1f2328;margin-top:3px;">${esc(promoCode)}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>` : ''}
          <tr>
            <td align="left" class="es-m-txt-c" style="padding:0;">
              <table cellspacing="0" cellpadding="0" border="0" role="presentation" style="border-collapse:collapse;display:inline-block;">
                <tr>
                  <td align="center" bgcolor="${esc(accent)}" style="border-radius:5px;background-color:${esc(accent)};">
                    <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="display:inline-block;padding:14px 32px;font-family:'Plus Jakarta Sans',Arial,sans-serif;font-size:13.5px;font-weight:800;letter-spacing:0.1em;text-transform:uppercase;color:#ffffff;text-decoration:none;border-radius:5px;">${esc(ctaText)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>

  ${renderEditorialFooter(vars, { isDark: false, unsubUrl })}

</td></tr></table>
</div></body></html>`;

    const text = `${headline}\n${subheadline}\n\n${bodyText}${promoCode ? `\n\nPromo Code: ${promoCode}` : ''}\n${ctaText}: ${ctaUrl}\n\nUnsubscribe: ${unsubUrl}`;
    return { subject, html, text };
}

function sanitizeCustomEmailHtml(rawHtml) {
    return String(rawHtml || '')
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
        .replace(/<iframe[\s\S]*?>[\s\S]*?<\/iframe>/gi, '')
        .replace(/<(svg|object|embed|applet|base|form|input|button|textarea|select|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
        .replace(/<(svg|object|embed|applet|base|form|input|button|textarea|select|meta)\b[^>]*\/?>/gi, '')
        .replace(/\son[a-z]+\s*=\s*(['"])[\s\S]*?\1/gi, '')
        .replace(/\son[a-z]+\s*=\s*[^\s>]+/gi, '')
        .replace(/(?:javascript|vbscript|data\s*:\s*text\/html)\s*:/gi, 'blocked:');
}

function renderEmailTemplate(template, runtimeVars = {}) {
    const vars = {
        appUrl: (env.APP_URL || 'http://localhost:3000').replace(/\/$/, ''),
        brandName: 'Rownaa Mobility',
        supportEmail: env.EMAIL?.user || 'rownaatravel@gmail.com',
        firstName: runtimeVars.name ? String(runtimeVars.name).trim().split(' ')[0] : 'Valued Member',
        name: runtimeVars.name || 'Valued Member',
        email: runtimeVars.email || 'member@rownaa.com',
        code: runtimeVars.code || '482910',
        unsubscribeUrl: runtimeVars.unsubscribeUrl || '',
        viewInBrowserUrl: runtimeVars.viewInBrowserUrl || '',
        ...runtimeVars
    };
    let extra = {};
    if (template.customBlocksJson) {
        try {
            extra = typeof template.customBlocksJson === 'string'
                ? JSON.parse(template.customBlocksJson)
                : template.customBlocksJson;
        } catch (_) {
            extra = {};
        }
    }
    const customRaw = template.customHtml !== undefined ? template.customHtml : extra.customHtml;
    if (customRaw && String(customRaw).trim()) {
        const subject = interpolate(template.subject, vars);
        const safeVars = { ...vars };
        const html = sanitizeCustomEmailHtml(interpolate(String(customRaw), safeVars, { escapeValues: true }));
        const text = `${interpolate(template.headline || subject, vars)}\n${interpolate(template.bodyText || '', vars)}\nOpen: ${safeHref(interpolate(template.ctaUrl, vars), vars.appUrl)}`;
        return { subject, html, text };
    }
    const style = template.designStyle || 'editorial_pastel';
    if (style === 'noir_luxury') return renderNoirLuxuryEmail(template, vars, extra);
    if (style === 'security_vault') return renderSecurityVaultEmail(template, vars, extra);
    return renderEditorialPastelEmail(template, vars, extra);
}

module.exports = {
    getDefaultEmailTemplates,
    renderEmailTemplate
};
