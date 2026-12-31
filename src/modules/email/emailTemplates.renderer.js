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
            preheader: 'Use your 6-digit login verification code within the next 15 minutes.',
            badgeText: 'SIGN-IN VERIFICATION',
            headline: 'Confirm Your Sign-In',
            subheadline: 'Hello {{firstName}}, your one-time access code is ready.',
            bodyText: 'Enter this 6-digit verification code on the Rownaa Mobility sign-in screen to unlock your portal securely. For your safety, never share this code with anyone.',
            promoCode: '',
            ctaText: 'Open Rownaa Portal',
            ctaUrl: '{{appUrl}}/login-sliding.html',
            heroImageUrl: '{{appUrl}}/assets/hero-luxury-chauffeur.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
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
            badgeText: 'ACCOUNT RECOVERY',
            headline: 'Reset Your Password',
            subheadline: 'Hello {{firstName}}, we received a request to recover your account.',
            bodyText: 'Use the 6-digit recovery code below to set a new password for your Rownaa Mobility account. All active sessions remain protected until verified.',
            promoCode: '',
            ctaText: 'Reset Password Now',
            ctaUrl: '{{appUrl}}/login-sliding.html',
            heroImageUrl: '{{appUrl}}/assets/hero-luxury-chauffeur.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                footerTip: 'Code valid for 15 minutes. Contact {{supportEmail}} immediately if you did not request a reset.'
            }),
            updatedAt: now
        },
        {
            id: 'welcome',
            name: 'First-Time Sign-In Welcome',
            category: 'lifecycle',
            designStyle: 'editorial_pastel',
            subject: 'Welcome to Rownaa Mobility, {{firstName}} — Your Private Ride Awaits!',
            preheader: 'Executive sedans, flagship SUVs, airport transfers & 10% welcome privilege inside.',
            badgeText: 'Welcome Aboard, {{firstName}}',
            headline: 'YOUR RIDE IS HERE!',
            subheadline: 'Chauffeur-Driven Luxury Across 64 Districts',
            bodyText: 'From Hazrat Shahjalal Airport arrivals to intercity highways and executive charters, experience punctual verified chauffeurs with transparent flat fares.',
            promoCode: 'WELCOME10',
            ctaText: 'Book First Ride',
            ctaUrl: '{{appUrl}}/customer-panel.html',
            heroImageUrl: '{{appUrl}}/assets/partner-chauffeur-pro.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                heroStats: [
                    { value: '24/7', label: 'DISPATCH' },
                    { value: '64', label: 'DISTRICTS' },
                    { value: '10%', label: 'FIRST RIDE' }
                ],
                gratitudeTitle: 'In Gratitude!',
                gratitudeCopy: 'Enjoy 10% off your first Airport Transfer, Hourly Charter, or Intercity Journey with Rownaa.',
                gratitudeImageUrl: '{{appUrl}}/assets/step-through-door.jpg',
                gratitudeCtaText: 'Start Booking',
                spotlights: [
                    {
                        tag: 'Executive Sedan · 4 Seats',
                        title: 'Executive Sedan',
                        description: 'Chilled dual-zone cabin, whisper-quiet ride, and uniformed chauffeur tailored for airport pickups and business meetings.',
                        oldPrice: '৳2,400',
                        price: '৳2,000',
                        imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Flagship SUV · VIP Class',
                        title: 'Luxury Prado SUV',
                        description: 'Commanding road presence, diplomatic-grade comfort, and priority highway dispatch for executives and VIP hosts.',
                        pricePrefix: 'FROM',
                        price: '৳4,500',
                        imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Family MPV · 7 Seats',
                        title: 'Toyota Noah AC',
                        description: 'Spacious 7-seat cabin with generous luggage space built for effortless family travel and weekend getaways.',
                        oldPrice: '৳3,000',
                        price: '৳2,500',
                        imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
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
            subject: 'Save Up To 20% On Your Next Rownaa Journey, {{firstName}}!',
            preheader: 'Handpicked executive fleet savings on Airport, Hourly & Intercity rides.',
            badgeText: 'Until This Offer Ends',
            headline: 'BIG SAVINGS ARE HERE!',
            subheadline: 'Exclusive Member Privilege Across Bangladesh',
            bodyText: 'Reserve your next Dhaka, Chattogram, Sylhet, or Cox\'s Bazar journey with verified chauffeurs, live GPS tracking, and transparent bKash, Nagad, or cash settlement.',
            promoCode: 'ROWNAA20',
            ctaText: 'Claim 20% Offer',
            ctaUrl: '{{appUrl}}/find-cars.html',
            heroImageUrl: '{{appUrl}}/assets/hero-luxury-chauffeur.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                heroStats: [
                    { value: '20%', label: 'MAX SAVE' },
                    { value: '100%', label: 'VERIFIED' },
                    { value: '0৳', label: 'SURPRISE FEE' }
                ],
                gratitudeTitle: 'In Gratitude!',
                gratitudeCopy: 'Take up to 20% off your next Airport Transfer, Hourly Charter, or Intercity Booking this week.',
                gratitudeImageUrl: '{{appUrl}}/assets/step-through-door.jpg',
                gratitudeCtaText: 'Explore Fleet',
                spotlights: [
                    {
                        tag: 'Executive SUV',
                        title: 'Flagship VIP SUV',
                        description: 'Highway-ready diplomatic comfort with dedicated senior chauffeur, tinted privacy, and instant confirmation.',
                        oldPrice: '৳5,500',
                        price: '৳4,400',
                        imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Business Sedan',
                        title: 'Executive Sedan',
                        description: 'Punctual city rides and airport pickups with spotless leather interiors and instant digital invoices.',
                        pricePrefix: 'FROM',
                        price: '৳1,900',
                        imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Group Van · 11 Seats',
                        title: 'Toyota HiAce Super GL',
                        description: 'Executive group transport for corporate delegations, weddings, airport transfers, and family tours.',
                        oldPrice: '৳4,200',
                        price: '৳3,400',
                        imageUrl: '{{appUrl}}/assets/real/toyota-hiace.jpg',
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
            subject: 'VIP FLASH EVENT: Extra 25% Off Rownaa Executive Chauffeurs',
            preheader: 'Limited-edition midnight release — lock your VIP flat tariff today.',
            badgeText: 'Limited VIP Window',
            headline: 'MIDNIGHT VIP DROP!',
            subheadline: 'Extra 25% Off Flagship Chauffeur Rides',
            bodyText: 'Step into black-tier chauffeur travel for Airport Transfers, Corporate Roadshows, and Intercity Highways. Lock your priority rate before the VIP window closes.',
            promoCode: 'VIPFLASH25',
            ctaText: 'Claim VIP Rate',
            ctaUrl: '{{appUrl}}/checkout.html',
            heroImageUrl: '{{appUrl}}/assets/hero-luxury-chauffeur.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                heroStats: [
                    { value: '25%', label: 'VIP OFF' },
                    { value: 'VIP', label: 'PRIORITY' },
                    { value: '48H', label: 'WINDOW' }
                ],
                gratitudeTitle: 'VIP Privilege!',
                gratitudeCopy: 'Unlock an extra 25% off Executive Sedans and Flagship SUVs on any Airport or Intercity booking.',
                gratitudeImageUrl: '{{appUrl}}/assets/partner-chauffeur-pro.jpg',
                gratitudeCtaText: 'Reserve VIP Ride',
                finePrint: 'Valid on Airport, Hourly & Intercity rides across Dhaka, Sylhet & Chattogram. Verified fleet + 24/7 dispatch included.',
                spotlights: [
                    {
                        tag: 'VIP Flagship SUV',
                        title: 'Black Edition SUV',
                        description: 'Diplomatic-grade cabin comfort, rear privacy glass, and executive airport meet-and-greet service.',
                        oldPrice: '৳5,500',
                        price: '৳4,125',
                        imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Business Class Sedan',
                        title: 'Obsidian Executive Sedan',
                        description: 'Silent ride quality for boardroom schedules, city commutes, and late-night international arrivals.',
                        pricePrefix: 'FROM',
                        price: '৳1,800',
                        imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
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
            subject: '{{firstName}}, your reserved Rownaa fare is still unlocked!',
            preheader: 'Complete your booking in 30 seconds with a priority 15% code inside.',
            badgeText: 'Your Route Is Waiting',
            headline: 'FINISH YOUR RIDE!',
            subheadline: 'We Held Your Executive Rate For You',
            bodyText: 'Paused while planning your trip? Return in one tap with priority chauffeur dispatch, verified driver credentials, and instant digital receipts.',
            promoCode: 'COMEBACK15',
            ctaText: 'Complete Booking',
            ctaUrl: '{{appUrl}}/customer-panel.html?tab=book',
            heroImageUrl: '{{appUrl}}/assets/partner-chauffeur-pro.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                heroStats: [
                    { value: '15%', label: 'WELCOME BACK' },
                    { value: '30S', label: 'CHECKOUT' },
                    { value: '24/7', label: 'SUPPORT' }
                ],
                gratitudeTitle: 'Just For You!',
                gratitudeCopy: 'Apply your priority comeback code at checkout to save 15% on your pending Rownaa booking.',
                gratitudeImageUrl: '{{appUrl}}/assets/step-through-door.jpg',
                gratitudeCtaText: 'Resume Booking',
                finePrint: 'Apply code at checkout. Valid for single or multi-day journeys with verified Rownaa chauffeurs.',
                spotlights: [
                    {
                        tag: 'Ready to Dispatch',
                        title: 'Executive Sedan',
                        description: 'Your preferred executive sedan is standing by with transparent flat pricing and live GPS tracking.',
                        oldPrice: '৳2,400',
                        price: '৳2,040',
                        imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
                        href: '{{appUrl}}/customer-panel.html?tab=book'
                    },
                    {
                        tag: 'Group Comfort',
                        title: 'Toyota Noah 7-Seater',
                        description: 'Bring the entire team or family together in a spotless, chilled 7-seat MPV.',
                        pricePrefix: 'FROM',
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
            subject: 'Weekend Escape: Sylhet, Cox\'s Bazar & Bandarban Awaits!',
            preheader: 'All-inclusive return tours with dedicated chauffeurs & spacious MPVs.',
            badgeText: 'Weekend Tour Edition',
            headline: 'ESCAPE THE CITY!',
            subheadline: 'Sylhet, Cox\'s Bazar & Hill Track Packages',
            bodyText: 'Plan an effortless family or corporate getaway with highway-ready MPVs and SUVs. Transparent fuel, tolls, and chauffeur allowance bundled upfront.',
            promoCode: 'TOUR300',
            ctaText: 'View Tour Packages',
            ctaUrl: '{{appUrl}}/customer-panel.html?tab=book',
            heroImageUrl: '{{appUrl}}/assets/partner-chauffeur-pro.jpg',
            accentColor: '#AC0702',
            isEnabled: 1,
            customBlocksJson: JSON.stringify({
                templateVersion: 'stripo_v3',
                heroStats: [
                    { value: '৳300', label: 'INSTANT OFF' },
                    { value: 'ROUND', label: 'TRIP DEALS' },
                    { value: 'AC', label: 'HIGHWAY FLEET' }
                ],
                gratitudeTitle: 'In Gratitude!',
                gratitudeCopy: 'Take ৳300 off any round-trip intercity escape or multi-day tour charter with dedicated highway chauffeur.',
                gratitudeImageUrl: '{{appUrl}}/assets/step-through-door.jpg',
                gratitudeCtaText: 'Plan Getaway',
                spotlights: [
                    {
                        tag: 'Best For Families · 7 Seats',
                        title: 'Toyota Noah Tour',
                        description: 'Smooth highway ride for Sylhet tea estates, Sreemangal resorts, and coastal Cox\'s Bazar drives.',
                        oldPrice: '৳14,500',
                        price: '৳12,800',
                        imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Group Adventure · 11 Seats',
                        title: 'HiAce Super GL',
                        description: 'Ideal for corporate retreats, university tours, and extended family trips across Bangladesh.',
                        pricePrefix: 'FROM',
                        price: '৳15,900',
                        imageUrl: '{{appUrl}}/assets/real/toyota-hiace.jpg',
                        href: '{{appUrl}}/checkout.html'
                    },
                    {
                        tag: 'Luxury Hill Tour',
                        title: 'Flagship Prado SUV',
                        description: 'Effortless comfort for Bandarban, Rangamati, and private executive weekend escapes.',
                        oldPrice: '৳22,000',
                        price: '৳19,500',
                        imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
                        href: '{{appUrl}}/checkout.html'
                    }
                ]
            }),
            updatedAt: now
        }
    ];
}

const BODY_FONT = "'trebuchet ms', 'lucida grande', 'lucida sans unicode', 'lucida sans', tahoma, sans-serif";
const DISPLAY_FONT = "Limelight, Georgia, 'Times New Roman', serif";
const BTN_FONT = "arial, 'helvetica neue', helvetica, sans-serif";

function buildStripoHead(title) {
    return `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:v="urn:schemas-microsoft-com:vml" lang="en">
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
<!--[if !mso]><!-- --><link href="https://fonts.googleapis.com/css2?family=Limelight&display=swap" rel="stylesheet" /><!--<![endif]-->
<!--[if mso]><xml><w:WordDocument xmlns:w="urn:schemas-microsoft-com:office:word"><w:DontUseAdvancedTypographyReadingMail/></w:WordDocument></xml><![endif]-->
<style type="text/css">
u + .body img ~ div div { display:none; }
#outlook a { padding:0; }
span.MsoHyperlink, span.MsoHyperlinkFollowed { color:inherit; mso-style-priority:99; }
a.es-button { mso-style-priority:100!important; text-decoration:none!important; }
a[x-apple-data-detectors], #MessageViewBody a { color:inherit!important; text-decoration:none!important; font-size:inherit!important; font-family:inherit!important; font-weight:inherit!important; line-height:inherit!important; }
.es-desk-hidden { display:none; float:left; overflow:hidden; width:0; max-height:0; line-height:0; mso-hide:all; }
@media only screen and (max-width:600px) {
  .es-m-p20r { padding-right:20px!important; }
  .es-m-p20l { padding-left:20px!important; }
  .es-m-p0r { padding-right:0px!important; }
  .es-m-p20b { padding-bottom:20px!important; }
  p, a { line-height:150%!important; }
  h1 { font-size:32px!important; line-height:38px!important; text-align:center!important; }
  h2 { font-size:24px!important; line-height:30px!important; text-align:center!important; }
  h3 { font-size:20px!important; text-align:center!important; }
  .es-m-txt-c, .es-m-txt-c h1, .es-m-txt-c h2, .es-m-txt-c h3, .es-m-txt-c p { text-align:center!important; }
  .es-left, .es-right, .es-adaptive table { width:100%!important; border-collapse:separate!important; float:none!important; }
  .es-content table, .es-header table, .es-footer table, .es-content, .es-footer, .es-header,
  table.es-header-body, table.es-content-body, table.es-footer-body { width:100%!important; max-width:600px!important; }
  .adapt-img { width:100%!important; height:auto!important; }
  .es-mobile-hidden, .es-hidden { display:none!important; }
  a.es-button { display:inline-block!important; font-size:16px!important; padding:14px 24px!important; line-height:120%!important; }
  .es-menu-1000.es-menu td a { font-size:12px!important; }
  .ee-hero-box { padding:24px 18px!important; }
  .ee-otp-digits { font-size:28px!important; letter-spacing:6px!important; }
}
</style>
</head>`;
}

function renderStripoHeader(vars, { isDark = false, accent = '#AC0702', viewUrl = '', ctaUrl = '' } = {}) {
    const bg = isDark ? '#111114' : '#FFFFFF';
    const ruleColor = isDark ? '#B89352' : '#666666';
    const navColor = isDark ? '#F5EFE6' : '#333333';
    const subtleColor = isDark ? '#9A9086' : '#777777';
    const iconBg = isDark ? '#241B19' : '#FFF4E6';
    const iconBorder = isDark ? '#B89352' : '#AC0702';
    const navAccentColor = isDark ? '#E8C16F' : accent;
    const logoWrapStyle = isDark
        ? 'display:inline-block;background-color:#FFFFFF;padding:8px 16px;border-radius:10px;'
        : 'display:inline-block;';
    const logoUrl = `${vars.appUrl}/assets/rownaa-logo.png`;

    return `
<table cellpadding="0" cellspacing="0" align="center" class="es-header" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;width:100%;table-layout:fixed !important;background-color:transparent;">
  <tbody>
    <tr>
      <td align="center" style="padding:0;Margin:0;">
        <table bgcolor="${bg}" align="center" cellpadding="0" cellspacing="0" class="es-header-body" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;background-color:${bg};width:600px;">
          <tbody>
            <tr>
              <td align="right" style="padding:10px 20px 0;Margin:0;">
                <a target="_blank" href="${esc(viewUrl)}" style="font-family:${BODY_FONT};font-size:11px;color:${subtleColor};text-decoration:underline;">View in Browser</a>
              </td>
            </tr>
            <tr>
              <td align="left" class="es-m-p20r es-m-p20l" style="padding:12px 0 18px;Margin:0;">
                <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
                  <tbody>
                    <tr>
                      <td align="center" style="padding:0 0 6px;Margin:0;font-size:0px;">
                        <a target="_blank" href="${esc(vars.appUrl)}" style="text-decoration:none;${logoWrapStyle}">
                          <img src="${esc(logoUrl)}" alt="Rownaa Logo" height="72" width="110" title="Rownaa Mobility" style="display:block;font-size:14px;border:0;outline:none;text-decoration:none;margin:0 auto;width:110px;height:72px;object-fit:contain;" />
                        </a>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:10px 0 5px;Margin:0;font-size:0;">
                        <table border="0" width="60%" cellpadding="0" cellspacing="0" role="presentation" style="border-spacing:0px;">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:2px solid ${ruleColor};background:none;height:0px;width:100%;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:0;Margin:0;">
                        <table cellpadding="0" cellspacing="0" width="100%" class="es-menu es-menu-1000" role="presentation" style="border-spacing:0px;">
                          <tbody>
                            <tr>
                              <td align="right" valign="middle" width="33.33%" style="Margin:0;border:0;padding:10px 8px;">
                                <a target="_blank" href="${esc(vars.appUrl)}/find-cars.html" style="text-decoration:none;font-family:${BODY_FONT};font-weight:normal;color:${navColor};font-size:15px;letter-spacing:0.04em;">
                                  <span style="display:inline-block;width:22px;height:22px;line-height:20px;text-align:center;border:1.5px solid ${iconBorder};border-radius:50%;background-color:${iconBg};color:${accent};font-size:11px;margin-right:6px;vertical-align:middle;">&#9733;</span>NEW FLEET
                                </a>
                              </td>
                              <td align="center" valign="middle" width="33.33%" style="Margin:0;border:0;padding:10px 8px;">
                                <a target="_blank" href="${esc(vars.appUrl)}/services.html" style="text-decoration:none;font-family:${BODY_FONT};font-weight:normal;color:${navColor};font-size:15px;letter-spacing:0.04em;">
                                  <span style="display:inline-block;width:22px;height:22px;line-height:20px;text-align:center;border:1.5px solid ${iconBorder};border-radius:50%;background-color:${iconBg};color:${accent};font-size:11px;margin-right:6px;vertical-align:middle;">&#10022;</span>PACKAGES
                                </a>
                              </td>
                              <td align="left" valign="middle" width="33.33%" style="Margin:0;border:0;padding:10px 8px;">
                                <a target="_blank" href="${esc(ctaUrl)}" style="text-decoration:none;font-family:${BODY_FONT};font-weight:bold;color:${navAccentColor};font-size:15px;letter-spacing:0.04em;">
                                  <span style="display:inline-block;width:22px;height:22px;line-height:20px;text-align:center;border:1.5px solid ${accent};border-radius:50%;background-color:${accent};color:#FFFFFF;font-size:11px;margin-right:6px;vertical-align:middle;">%</span>OFFERS!
                                </a>
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:5px 0 6px;Margin:0;font-size:0;">
                        <table border="0" width="60%" cellpadding="0" cellspacing="0" role="presentation" style="border-spacing:0px;">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:2px solid ${ruleColor};background:none;height:0px;width:100%;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </td>
    </tr>
  </tbody>
</table>`;
}

function renderStripoDividerRow({ isDark = false, accent = '#AC0702', symbol = '&#10022;' } = {}) {
    const lineCol = isDark ? '#B89352' : '#666666';
    const ringCol = isDark ? '#B89352' : '#AC0702';
    const emblemBg = isDark ? '#1D1816' : '#FFF7EC';
    const glyphCol = isDark ? '#D4AF37' : accent;

    return `
<tr>
  <td align="left" style="padding:24px 20px 0;Margin:0;">
    <!--[if mso]><table style="width:560px" cellpadding="0" cellspacing="0"><tr><td style="width:220px" valign="middle"><![endif]-->
    <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
      <tbody>
        <tr>
          <td width="40%" align="center" valign="middle" style="padding:0;">
            <table border="0" width="75%" cellpadding="0" cellspacing="0" role="presentation">
              <tbody><tr><td style="border-bottom:2px solid ${lineCol};height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
            </table>
          </td>
          <td width="20%" align="center" valign="middle" style="padding:0;">
            <table border="0" cellpadding="0" cellspacing="0" role="presentation" style="margin:0 auto;">
              <tbody>
                <tr>
                  <td align="center" valign="middle" width="48" height="48" style="width:48px;height:48px;border:2px solid ${ringCol};border-radius:50%;background-color:${emblemBg};font-family:${DISPLAY_FONT};font-size:20px;line-height:44px;color:${glyphCol};text-align:center;">
                    ${symbol}
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
          <td width="40%" align="center" valign="middle" style="padding:0;">
            <table border="0" width="75%" cellpadding="0" cellspacing="0" role="presentation">
              <tbody><tr><td style="border-bottom:2px solid ${lineCol};height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td>
</tr>`;
}

function renderStripoSpotlights(spotlights, vars, { isDark = false, accent = '#AC0702', ctaUrl = '' } = {}) {
    if (!Array.isArray(spotlights) || spotlights.length === 0) return '';
    const titleColor = isDark ? '#FFFFFF' : '#333333';
    const bodyColor = isDark ? '#C8C0B8' : '#333333';
    const oldPriceColor = isDark ? '#8C847C' : '#666666';
    const priceHighlight = isDark ? '#E8C16F' : accent;
    const imgBorder = isDark ? '1px solid #2D2623' : '0';

    return spotlights.map((sp, idx) => {
        const spTitle = esc(interpolate(sp.title || 'Executive Fleet', vars));
        const spDesc = esc(interpolate(sp.description || 'Chilled AC vehicle with uniformed chauffeur, live GPS tracking, and transparent flat fare.', vars));
        const oldP = esc(interpolate(sp.oldPrice || '', vars));
        const newP = esc(interpolate(sp.price || '', vars));
        const pricePrefix = esc(interpolate(sp.pricePrefix || '', vars));
        const spHref = esc(safeHref(interpolate(sp.href, vars), ctaUrl));
        const spImg = esc(safeHref(interpolate(sp.imageUrl, vars), `${vars.appUrl}/assets/fleet-sedan-pro.jpg`));
        const textFirst = idx % 2 === 0;
        const symbols = ['&#10022;', '&#10040;', '&#10023;'];

        const priceHtml = newP
            ? (pricePrefix
                ? `<span style="color:${titleColor};font-size:18px;">${pricePrefix}</span>&nbsp;&nbsp;<span style="color:${priceHighlight};font-size:24px;font-weight:bold;">${newP}</span>`
                : `${oldP ? `<s style="text-decoration:line-through;color:${oldPriceColor};">${oldP}</s>&nbsp;&nbsp;` : ''}<span style="color:${priceHighlight};font-size:24px;font-weight:bold;">${newP}</span>`)
            : '';

        const textCol = `
        <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
          <tbody>
            <tr>
              <td align="left" class="es-m-txt-c" style="padding:18px 0 0;Margin:0;">
                <h2 class="p_name" style="Margin:0;font-family:${DISPLAY_FONT};mso-line-height-rule:exactly;letter-spacing:0;font-size:24px;font-style:normal;font-weight:normal;line-height:29px;color:${titleColor};">${spTitle}</h2>
              </td>
            </tr>
            <tr>
              <td align="left" class="es-m-txt-c" style="padding:10px 0;Margin:0;">
                <p class="p_description es-m-txt-c" style="Margin:0;mso-line-height-rule:exactly;font-family:${BODY_FONT};line-height:21px;letter-spacing:0;font-weight:normal;color:${bodyColor};font-size:14px;">${spDesc}</p>
              </td>
            </tr>
            ${priceHtml ? `
            <tr>
              <td align="left" class="es-m-txt-c" style="padding:5px 0;Margin:0;">
                <h3 style="Margin:0;font-family:${DISPLAY_FONT};mso-line-height-rule:exactly;letter-spacing:0;font-size:20px;font-style:normal;font-weight:normal;line-height:29px;color:${titleColor};">${priceHtml}</h3>
              </td>
            </tr>` : ''}
            <tr>
              <td align="left" class="es-m-txt-c" style="padding:15px 0 18px;Margin:0;">
                <span class="es-button-border" style="border-style:solid;border-color:${accent};background:${accent};border-width:0px;display:inline-block;border-radius:5px;width:auto;">
                  <a href="${spHref}" target="_blank" class="es-button" style="mso-style-priority:100 !important;text-decoration:none !important;mso-line-height-rule:exactly;color:#FFFFFF;font-size:18px;font-weight:normal;padding:15px 35px;display:inline-block;background:${accent};border-radius:5px;font-family:${BTN_FONT};font-style:normal;line-height:22px;width:auto;text-align:center;letter-spacing:0;mso-padding-alt:0;mso-border-alt:10px solid ${accent};">&#9656;&nbsp;&nbsp;Book Now</a>
                </span>
              </td>
            </tr>
          </tbody>
        </table>`;

        const imgCol = `
        <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
          <tbody>
            <tr>
              <td align="center" style="padding:0;Margin:0;font-size:0px;">
                <a target="_blank" href="${spHref}" style="text-decoration:none;">
                  <img src="${spImg}" alt="${spTitle}" width="270" height="250" class="adapt-img p_image" style="display:block;width:270px;max-width:100%;height:250px;object-fit:cover;font-size:14px;border:${imgBorder};border-radius:6px;outline:none;text-decoration:none;margin:0;" />
                </a>
              </td>
            </tr>
          </tbody>
        </table>`;

        return `
        ${renderStripoDividerRow({ isDark, accent, symbol: symbols[idx % symbols.length] })}
        <tr>
          <td align="left" style="padding:20px 20px ${idx === spotlights.length - 1 ? '26px' : '6px'};Margin:0;">
            <!--[if mso]><table style="width:560px" cellpadding="0" cellspacing="0"><tr><td style="width:270px" valign="top"><![endif]-->
            <table cellpadding="0" cellspacing="0" align="left" class="es-left" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;float:left;width:270px;">
              <tbody>
                <tr>
                  <td align="left" class="es-m-p20b" style="padding:0;Margin:0;width:270px;">
                    ${textFirst ? textCol : imgCol}
                  </td>
                </tr>
              </tbody>
            </table>
            <!--[if mso]></td><td style="width:20px"></td><td style="width:270px" valign="top"><![endif]-->
            <table cellpadding="0" cellspacing="0" align="right" class="es-right" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;float:right;width:270px;">
              <tbody>
                <tr>
                  <td align="left" style="padding:0;Margin:0;width:270px;">
                    ${textFirst ? imgCol : textCol}
                  </td>
                </tr>
              </tbody>
            </table>
            <!--[if mso]></td></tr></table><![endif]-->
          </td>
        </tr>`;
    }).join('');
}

function renderStripoFooter(vars, { isDark = false, unsubUrl = '' } = {}) {
    const bg = isDark ? '#111114' : '#FFFFFF';
    const ruleColor = isDark ? '#B89352' : '#666666';
    const navColor = isDark ? '#F5EFE6' : '#402218';
    const badgeBorder = isDark ? '#B89352' : '#402218';
    const badgeBg = isDark ? '#1C1816' : '#FFF7EC';
    const socialBorder = isDark ? '#B89352' : '#333333';
    const socialInk = isDark ? '#F5EFE6' : '#333333';
    const legalColor = isDark ? '#A89F96' : '#333333';
    const safeUnsub = esc(unsubUrl || `${vars.appUrl}/customer-panel.html`);

    const navItems = [
        { label: 'About us', glyph: '&#9733;', href: `${vars.appUrl}/index.html` },
        { label: 'Fleet', glyph: '&#9670;', href: `${vars.appUrl}/find-cars.html` },
        { label: 'Corporate', glyph: '&#10022;', href: `${vars.appUrl}/corporate.html` },
        { label: 'My Portal', glyph: '&#9673;', href: `${vars.appUrl}/customer-panel.html` }
    ];

    const socialItems = [
        { label: 'f', title: 'Facebook', href: `${vars.appUrl}` },
        { label: 'X', title: 'X', href: `${vars.appUrl}` },
        { label: 'IG', title: 'Instagram', href: `${vars.appUrl}` },
        { label: '&#9654;', title: 'YouTube', href: `${vars.appUrl}` }
    ];

    return `
<table cellpadding="0" cellspacing="0" align="center" class="es-footer" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;width:100%;table-layout:fixed !important;background-color:transparent;">
  <tbody>
    <tr>
      <td align="center" style="padding:0;Margin:0;">
        <table bgcolor="${bg}" align="center" cellpadding="0" cellspacing="0" class="es-footer-body" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;background-color:${bg};width:600px;">
          <tbody>
            <tr>
              <td align="left" style="Margin:0;padding:20px;">
                <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
                  <tbody>
                    <tr>
                      <td align="center" style="padding:5px 0 12px;Margin:0;font-size:0;">
                        <table border="0" width="85%" cellpadding="0" cellspacing="0" role="presentation">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:2px solid ${ruleColor};height:0px;width:100%;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td style="padding:0;Margin:0;">
                        <table cellpadding="0" cellspacing="0" width="100%" class="es-menu es-menu-1000" role="presentation" style="border-spacing:0px;">
                          <tbody>
                            <tr>
                              ${navItems.map(item => `
                              <td align="center" valign="top" width="25%" style="Margin:0;border:0;padding:10px 5px;">
                                <a target="_blank" href="${esc(item.href)}" style="text-decoration:none;font-family:${BODY_FONT};font-weight:normal;display:block;color:${navColor};font-size:14px;">
                                  <span style="display:inline-block;width:34px;height:34px;line-height:32px;text-align:center;border:1.5px solid ${badgeBorder};border-radius:50%;background-color:${badgeBg};color:${navColor};font-size:15px;margin-bottom:6px;">${item.glyph}</span><br />${item.label}
                                </a>
                              </td>`).join('')}
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:10px 0 14px;Margin:0;font-size:0;">
                        <table border="0" width="85%" cellpadding="0" cellspacing="0" role="presentation">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:2px solid ${ruleColor};height:0px;width:100%;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:12px 0 16px;Margin:0;">
                        <table cellpadding="0" cellspacing="0" role="presentation" style="border-spacing:0px;margin:0 auto;">
                          <tbody>
                            <tr>
                              ${socialItems.map((s, i) => `
                              <td align="center" valign="top" style="padding:0 ${i < socialItems.length - 1 ? '18px' : '0'} 0 0;Margin:0;">
                                <a target="_blank" href="${esc(s.href)}" title="${s.title}" style="display:inline-block;width:28px;height:28px;line-height:26px;text-align:center;border:1.5px solid ${socialBorder};border-radius:3px;font-family:${BTN_FONT};font-size:12px;font-weight:bold;color:${socialInk};text-decoration:none;">${s.label}</a>
                              </td>`).join('')}
                            </tr>
                          </tbody>
                        </table>
                      </td>
                    </tr>
                    <tr>
                      <td align="center" style="padding:6px 12px 12px;Margin:0;">
                        <p style="Margin:0;mso-line-height-rule:exactly;font-family:${BODY_FONT};line-height:18px;letter-spacing:0;font-weight:normal;color:${legalColor};font-size:12px;">
                          You are receiving this email because you registered or booked with ${esc(vars.brandName)} (Dhaka, Bangladesh &middot; 64 Districts). Make sure our messages get to your Inbox by adding <strong>${esc(vars.supportEmail)}</strong> to your contacts.<br /><br />
                          <strong>
                            <a target="_blank" href="${esc(vars.appUrl)}/privacy.html" style="text-decoration:underline;color:${legalColor};font-size:12px;">Privacy Policy</a> &nbsp;|&nbsp;
                            <a target="_blank" href="${safeUnsub}" style="text-decoration:underline;color:${legalColor};font-size:12px;">Unsubscribe</a>
                          </strong>
                        </p>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </td>
            </tr>
          </tbody>
        </table>
      </td>
    </tr>
  </tbody>
</table>`;
}

function renderStripoHeroPoster({ heroImg, badge, headline, subheadline, bodyText, ctaText, ctaUrl, accent, heroStats, isDark = false }) {
    const fallbackBg = isDark ? '#141112' : '#2A1D1B';
    const scrimBg = isDark ? 'rgba(14, 12, 14, 0.78)' : 'rgba(22, 14, 14, 0.72)';
    const scrimBorder = isDark ? '#B89352' : '#FFE8C9';
    const ruleColor = isDark ? '#D4AF37' : '#FFE8C9';
    const subColor = isDark ? '#E8C16F' : '#FFE8C9';
    const stats = Array.isArray(heroStats) && heroStats.length === 3
        ? heroStats
        : [
            { value: '24/7', label: 'DISPATCH' },
            { value: '64', label: 'DISTRICTS' },
            { value: '100%', label: 'VERIFIED' }
        ];

    return `
<table cellspacing="0" cellpadding="0" align="center" class="es-content" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;width:100%;table-layout:fixed !important;">
  <tbody>
    <tr>
      <td align="center" style="padding:0;Margin:0;">
        <table cellspacing="0" cellpadding="0" bgcolor="${fallbackBg}" align="center" background="${esc(heroImg)}" class="es-content-body" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;background-color:${fallbackBg};background-image:url('${esc(heroImg)}');background-size:cover;background-repeat:no-repeat;background-position:center center;width:600px;">
          <tbody>
            <tr>
              <td align="center" valign="middle" background="${esc(heroImg)}" style="padding:52px 34px;Margin:0;background-image:url('${esc(heroImg)}');background-size:cover;background-repeat:no-repeat;background-position:center center;">
                <!--[if gte mso 9]>
                <v:rect xmlns:v="urn:schemas-microsoft-com:vml" fill="true" stroke="false" style="width:600px;height:520px;">
                  <v:fill type="frame" src="${esc(heroImg)}" color="${fallbackBg}" />
                  <v:textbox inset="40px,40px,40px,40px">
                <![endif]-->
                <table cellpadding="0" cellspacing="0" width="100%" align="center" role="presentation" style="max-width:440px;margin:0 auto;background-color:${scrimBg};border:1px solid ${scrimBorder};border-radius:6px;">
                  <tbody>
                    <tr>
                      <td align="center" class="ee-hero-box" style="padding:32px 26px 34px;Margin:0;">
                        ${badge ? `
                        <h2 style="Margin:0;font-family:${DISPLAY_FONT};mso-line-height-rule:exactly;letter-spacing:0.02em;font-size:28px;font-style:normal;font-weight:normal;line-height:34px;color:${subColor};">${esc(badge)}</h2>` : ''}

                        <table border="0" width="38%" cellpadding="0" cellspacing="0" role="presentation" style="margin:14px auto 12px;">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:3px solid ${ruleColor};height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>

                        <!-- Stripo Art Deco Stat / Offer Plaque -->
                        <table border="0" width="100%" cellpadding="0" cellspacing="0" role="presentation" style="margin:6px auto;max-width:340px;">
                          <tbody>
                            <tr>
                              ${stats.map((st, idx) => `
                              <td width="33.33%" align="center" style="padding:8px 4px;${idx < 2 ? `border-right:1px solid ${ruleColor};` : ''}">
                                <div style="font-family:${DISPLAY_FONT};font-size:24px;line-height:28px;color:#FFFFFF;font-weight:normal;">${esc(st.value)}</div>
                                <div style="font-family:${BODY_FONT};font-size:10px;line-height:14px;color:${subColor};letter-spacing:0.12em;text-transform:uppercase;margin-top:2px;">${esc(st.label)}</div>
                              </td>`).join('')}
                            </tr>
                          </tbody>
                        </table>

                        <table border="0" width="38%" cellpadding="0" cellspacing="0" role="presentation" style="margin:12px auto 16px;">
                          <tbody><tr><td style="padding:0;Margin:0;border-bottom:3px solid ${ruleColor};height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                        </table>

                        <h1 style="Margin:0 0 12px;font-family:${DISPLAY_FONT};mso-line-height-rule:exactly;letter-spacing:0.02em;font-size:48px;font-style:normal;font-weight:normal;line-height:54px;color:#FFFFFF;">${esc(headline)}</h1>

                        ${subheadline ? `<p style="Margin:0 0 10px;font-family:${BODY_FONT};font-size:15px;line-height:22px;color:${subColor};font-weight:bold;">${esc(subheadline)}</p>` : ''}
                        ${bodyText ? `<p style="Margin:0 0 24px;font-family:${BODY_FONT};font-size:14px;line-height:21px;color:#F3EDE6;">${esc(bodyText)}</p>` : ''}

                        <span class="es-button-border" style="border-style:solid;border-color:${accent};background:${accent};border-width:0px;display:inline-block;border-radius:5px;width:auto;">
                          <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="mso-style-priority:100 !important;text-decoration:none !important;mso-line-height-rule:exactly;color:#FFFFFF;font-size:18px;font-weight:normal;padding:18px 36px;display:inline-block;background:${accent};border-radius:5px;font-family:${BTN_FONT};font-style:normal;line-height:22px;width:auto;text-align:center;letter-spacing:0.02em;mso-padding-alt:0;mso-border-alt:10px solid ${accent};">&#9733;&nbsp;&nbsp;${esc(ctaText)}</a>
                        </span>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <!--[if gte mso 9]></v:textbox></v:rect><![endif]-->
              </td>
            </tr>
          </tbody>
        </table>
      </td>
    </tr>
  </tbody>
</table>`;
}

function renderStripoGratitudeSplit({ gratitudeTitle, gratitudeCopy, gratitudeImg, gratitudeCtaText, promoCode, ctaUrl, accent, isDark = false }) {
    const outerBg = isDark ? '#1B1615' : '#FFE8C9';
    const boxBg = isDark ? '#291E1C' : '#FED7A6';
    const boxBorder = isDark ? '#D4AF37' : accent;
    const titleColor = isDark ? '#F5EFE6' : '#333333';
    const textColor = isDark ? '#D6CCC2' : '#333333';
    const codeColor = isDark ? '#FFE8C9' : '#333333';

    return `
<tr>
  <td align="left" bgcolor="${outerBg}" style="padding:24px 20px;Margin:0;background-color:${outerBg};">
    <!--[if mso]><table style="width:560px" cellpadding="0" cellspacing="0"><tr><td style="width:270px" valign="middle"><![endif]-->
    <table cellpadding="0" cellspacing="0" align="left" class="es-left" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;float:left;width:270px;">
      <tbody>
        <tr>
          <td align="center" class="es-m-p20b" style="padding:0;Margin:0;width:270px;">
            <a target="_blank" href="${esc(ctaUrl)}" style="text-decoration:none;">
              <img src="${esc(gratitudeImg)}" alt="Rownaa Hospitality" width="270" height="380" class="adapt-img" style="display:block;width:270px;max-width:100%;height:380px;object-fit:cover;font-size:14px;border:0;border-radius:6px;outline:none;text-decoration:none;margin:0;" />
            </a>
          </td>
        </tr>
      </tbody>
    </table>
    <!--[if mso]></td><td style="width:20px"></td><td style="width:270px" valign="middle"><![endif]-->
    <table cellpadding="0" cellspacing="0" align="right" class="es-right" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;float:right;width:270px;">
      <tbody>
        <tr>
          <td align="left" style="padding:0;Margin:0;width:270px;">
            <table cellpadding="0" cellspacing="0" width="100%" role="presentation" style="border-spacing:0px;">
              <tbody>
                <tr>
                  <td align="center" class="es-m-txt-c" style="padding:24px 0 0;Margin:0;">
                    <h2 style="Margin:0;font-family:${DISPLAY_FONT};mso-line-height-rule:exactly;letter-spacing:0;font-size:36px;font-style:normal;font-weight:normal;line-height:42px;color:${titleColor};">${esc(gratitudeTitle)}</h2>
                  </td>
                </tr>
                <tr>
                  <td align="center" class="es-m-txt-c" style="padding:18px 4px 24px;Margin:0;">
                    <p style="Margin:0;mso-line-height-rule:exactly;font-family:${BODY_FONT};line-height:26px;letter-spacing:0;font-weight:normal;color:${textColor};font-size:18px;">${esc(gratitudeCopy)}</p>
                  </td>
                </tr>
                ${promoCode ? `
                <tr>
                  <td align="left" style="padding:0;Margin:0;border-radius:5px;overflow:hidden;width:270px;">
                    <table cellpadding="0" cellspacing="0" width="100%" bgcolor="${boxBg}" style="border-spacing:0px;border:2px solid ${boxBorder};background-color:${boxBg};border-radius:5px;border-collapse:separate;" role="presentation">
                      <tbody>
                        <tr>
                          <td align="center" style="Margin:0;padding:18px 10px;">
                            <p class="es-m-txt-c" style="Margin:0;mso-line-height-rule:exactly;font-family:${BODY_FONT};line-height:28px;letter-spacing:0.04em;font-weight:bold;color:${codeColor};font-size:19px;">PROMO CODE: ${esc(promoCode)}</p>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </td>
                </tr>` : ''}
                <tr>
                  <td align="center" style="padding:22px 0 0;Margin:0;">
                    <span class="es-button-border" style="border-style:solid;border-color:${accent};background:${accent};border-width:0px;display:inline-block;border-radius:5px;width:auto;">
                      <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="mso-style-priority:100 !important;text-decoration:none !important;mso-line-height-rule:exactly;color:#FFFFFF;font-size:18px;font-weight:normal;padding:18px 34px;display:inline-block;background:${accent};border-radius:5px;font-family:${BTN_FONT};font-style:normal;line-height:22px;width:auto;text-align:center;letter-spacing:0;mso-padding-alt:0;mso-border-alt:10px solid ${accent};">&#9733;&nbsp;&nbsp;${esc(gratitudeCtaText)}</a>
                    </span>
                  </td>
                </tr>
              </tbody>
            </table>
          </td>
        </tr>
      </tbody>
    </table>
    <!--[if mso]></td></tr></table><![endif]-->
  </td>
</tr>`;
}

function normalizeCrimsonAccent(rawColor) {
    const legacyNeon = ['#d4ff00', '#f6e070', '#ff74c7', '#10b981', '#38bdf8', '#f09870', '#a61c1c', '#9b1c1c', '#0f766e'];
    const c = String(rawColor || '').trim();
    if (!/^#[0-9a-f]{3,8}$/i.test(c) || legacyNeon.includes(c.toLowerCase())) {
        return '#AC0702';
    }
    return c;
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
    const heroImg = safeHref(interpolate(tpl.heroImageUrl, vars), `${vars.appUrl}/assets/partner-chauffeur-pro.jpg`);
    const accent = normalizeCrimsonAccent(tpl.accentColor);
    const unsubUrl = safeHref(vars.unsubscribeUrl, `${vars.appUrl}/customer-panel.html`);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const gratitudeTitle = interpolate(extra.gratitudeTitle || 'In Gratitude!', vars);
    const gratitudeCopy = interpolate(extra.gratitudeCopy || 'Enjoy priority savings on your next Airport Transfer, Hourly Charter, or Intercity Journey with Rownaa.', vars);
    const gratitudeImg = safeHref(interpolate(extra.gratitudeImageUrl, vars), `${vars.appUrl}/assets/step-through-door.jpg`);
    const gratitudeCtaText = interpolate(extra.gratitudeCtaText || ctaText || 'Start Booking', vars);

    const defaultSpotlights = [
        {
            tag: 'Executive Sedan · 4 Seats',
            title: 'Executive Sedan',
            description: 'Chilled dual-zone cabin, whisper-quiet ride, and uniformed chauffeur tailored for airport pickups and business meetings.',
            oldPrice: '৳2,400',
            price: '৳2,000',
            imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Flagship SUV · VIP Class',
            title: 'Luxury Prado SUV',
            description: 'Commanding road presence, diplomatic-grade comfort, and priority highway dispatch for executives and VIP hosts.',
            pricePrefix: 'FROM',
            price: '৳4,500',
            imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Family MPV · 7 Seats',
            title: 'Toyota Noah AC',
            description: 'Spacious 7-seat cabin with generous luggage space built for effortless family travel and weekend getaways.',
            oldPrice: '৳3,000',
            price: '৳2,500',
            imageUrl: '{{appUrl}}/assets/real/toyota-noah.jpg',
            href: '{{appUrl}}/checkout.html'
        }
    ];
    const spotlights = Array.isArray(extra.spotlights) && extra.spotlights.length ? extra.spotlights : defaultSpotlights;

    const html = `${buildStripoHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:${BODY_FONT};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;padding:0;Margin:0;background-color:#FFFFFF;">
<div dir="ltr" class="es-wrapper-color" lang="en" style="background-color:#FFFFFF;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
  <table width="100%" cellspacing="0" cellpadding="0" class="es-wrapper" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;padding:0;Margin:0;width:100%;height:100%;background-color:#FFFFFF;">
    <tbody>
      <tr>
        <td valign="top" style="padding:0;Margin:0;">
          ${renderStripoHeader(vars, { isDark: false, accent, viewUrl, ctaUrl })}
          ${renderStripoHeroPoster({ heroImg, badge, headline, subheadline, bodyText, ctaText, ctaUrl, accent, heroStats: extra.heroStats, isDark: false })}

          <!-- Alternating 270px Studio Showcases + Warm #FFE8C9 Gratitude Split -->
          <table cellpadding="0" cellspacing="0" align="center" class="es-content" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;width:100%;table-layout:fixed !important;">
            <tbody>
              <tr>
                <td align="center" style="padding:0;Margin:0;">
                  <table bgcolor="#FFFFFF" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;background-color:#FFFFFF;width:600px;">
                    <tbody>
                      ${renderStripoSpotlights(spotlights, vars, { isDark: false, accent, ctaUrl })}
                      ${renderStripoGratitudeSplit({ gratitudeTitle, gratitudeCopy, gratitudeImg, gratitudeCtaText, promoCode, ctaUrl, accent, isDark: false })}
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>

          ${renderStripoFooter(vars, { isDark: false, unsubUrl })}
        </td>
      </tr>
    </tbody>
  </table>
</div>
</body>
</html>`;

    const text = `${headline}\n${subheadline}\n\n${bodyText}${promoCode ? `\n\nPROMO CODE: ${promoCode}` : ''}\n${ctaText}: ${ctaUrl}\n\nUnsubscribe: ${unsubUrl}`;
    return { subject, html, text };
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
    const heroImg = safeHref(interpolate(tpl.heroImageUrl, vars), `${vars.appUrl}/assets/hero-luxury-chauffeur.jpg`);
    const accent = normalizeCrimsonAccent(tpl.accentColor);
    const unsubUrl = safeHref(vars.unsubscribeUrl, `${vars.appUrl}/customer-panel.html`);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const gratitudeTitle = interpolate(extra.gratitudeTitle || 'VIP Privilege!', vars);
    const gratitudeCopy = interpolate(extra.gratitudeCopy || 'Redeem your priority VIP voucher on any Executive Sedan or Flagship SUV journey.', vars);
    const gratitudeImg = safeHref(interpolate(extra.gratitudeImageUrl, vars), `${vars.appUrl}/assets/partner-chauffeur-pro.jpg`);
    const gratitudeCtaText = interpolate(extra.gratitudeCtaText || ctaText || 'Reserve VIP Ride', vars);
    const finePrint = interpolate(extra.finePrint || 'Valid on Airport, Hourly & Intercity rides across Bangladesh.', vars);

    const defaultSpotlights = [
        {
            tag: 'VIP Flagship SUV',
            title: 'Black Edition SUV',
            description: 'Diplomatic-grade cabin comfort, rear privacy glass, and executive airport meet-and-greet service.',
            oldPrice: '৳5,500',
            price: '৳4,125',
            imageUrl: '{{appUrl}}/assets/fleet-suv-pro.jpg',
            href: '{{appUrl}}/checkout.html'
        },
        {
            tag: 'Business Class Sedan',
            title: 'Obsidian Executive Sedan',
            description: 'Silent ride quality for boardroom schedules, city commutes, and late-night international arrivals.',
            pricePrefix: 'FROM',
            price: '৳1,800',
            imageUrl: '{{appUrl}}/assets/fleet-sedan-pro.jpg',
            href: '{{appUrl}}/checkout.html'
        }
    ];
    const spotlights = Array.isArray(extra.spotlights) && extra.spotlights.length ? extra.spotlights : defaultSpotlights;

    const html = `${buildStripoHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:${BODY_FONT};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;padding:0;Margin:0;background-color:#FFFFFF;">
<div dir="ltr" class="es-wrapper-color" lang="en" style="background-color:#FFFFFF;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
  <table width="100%" cellspacing="0" cellpadding="0" class="es-wrapper" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;padding:0;Margin:0;width:100%;height:100%;background-color:#FFFFFF;">
    <tbody>
      <tr>
        <td valign="top" style="padding:0;Margin:0;">
          ${renderStripoHeader(vars, { isDark: true, accent, viewUrl, ctaUrl })}
          ${renderStripoHeroPoster({ heroImg, badge, headline, subheadline, bodyText, ctaText, ctaUrl, accent, heroStats: extra.heroStats, isDark: true })}

          <table cellpadding="0" cellspacing="0" align="center" class="es-content" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;width:100%;table-layout:fixed !important;">
            <tbody>
              <tr>
                <td align="center" style="padding:0;Margin:0;">
                  <table bgcolor="#111114" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="mso-table-lspace:0pt;mso-table-rspace:0pt;border-spacing:0px;background-color:#111114;width:600px;">
                    <tbody>
                      ${renderStripoSpotlights(spotlights, vars, { isDark: true, accent, ctaUrl })}
                      ${renderStripoGratitudeSplit({ gratitudeTitle, gratitudeCopy, gratitudeImg, gratitudeCtaText, promoCode, ctaUrl, accent, isDark: true })}
                      <tr>
                        <td align="center" style="padding:18px 28px 6px;Margin:0;background-color:#111114;">
                          <p style="Margin:0;font-family:${BODY_FONT};font-size:12px;line-height:18px;color:#9A9086;">${esc(finePrint)}</p>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
            </tbody>
          </table>

          ${renderStripoFooter(vars, { isDark: true, unsubUrl })}
        </td>
      </tr>
    </tbody>
  </table>
</div>
</body>
</html>`;

    const text = `${headline}\n${subheadline}\n\n${bodyText}${promoCode ? `\n\nPROMO CODE: ${promoCode}` : ''}\n${ctaText}: ${ctaUrl}\n\nUnsubscribe: ${unsubUrl}`;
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
    const accent = normalizeCrimsonAccent(tpl.accentColor);
    const footerTip = interpolate(extra.footerTip || 'This code expires in 15 minutes.', vars);
    const viewUrl = safeHref(vars.viewInBrowserUrl, `${vars.appUrl}/api/email/view/${encodeURIComponent(tpl.id)}`);
    const logoUrl = `${vars.appUrl}/assets/rownaa-logo.png`;

    const html = `${buildStripoHead(subject)}
<body class="body" style="width:100%;height:100%;font-family:${BODY_FONT};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;padding:0;Margin:0;background-color:#FFFFFF;">
<div dir="ltr" class="es-wrapper-color" lang="en" style="background-color:#FFFFFF;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
  <table width="100%" cellspacing="0" cellpadding="0" class="es-wrapper" role="none" style="border-spacing:0px;padding:0;Margin:0;width:100%;background-color:#FFFFFF;">
    <tbody>
      <tr>
        <td align="center" valign="top" style="padding:12px 0 28px;Margin:0;">

          <table bgcolor="#FFFFFF" align="center" cellpadding="0" cellspacing="0" class="es-header-body" role="none" style="border-spacing:0px;background-color:#FFFFFF;width:600px;">
            <tbody>
              <tr>
                <td align="right" style="padding:6px 20px 0;">
                  <a target="_blank" href="${esc(viewUrl)}" style="font-family:${BODY_FONT};font-size:11px;color:#777777;text-decoration:underline;">View in Browser</a>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:10px 20px 6px;">
                  <a target="_blank" href="${esc(vars.appUrl)}" style="text-decoration:none;">
                    <img src="${esc(logoUrl)}" alt="Rownaa Logo" width="110" height="72" style="display:block;width:110px;height:72px;object-fit:contain;border:0;margin:0 auto;" />
                  </a>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:12px 0 8px;">
                  <table border="0" width="60%" cellpadding="0" cellspacing="0" role="presentation">
                    <tbody><tr><td style="border-bottom:2px solid #666666;height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:14px 30px 6px;">
                  <p style="Margin:0 0 8px;font-family:${BODY_FONT};font-size:12px;font-weight:bold;letter-spacing:0.16em;text-transform:uppercase;color:${accent};">${esc(badge)}</p>
                  <h1 style="Margin:0 0 10px;font-family:${DISPLAY_FONT};font-size:36px;line-height:42px;font-weight:normal;color:#333333;">${esc(headline)}</h1>
                  <p style="Margin:0;font-family:${BODY_FONT};font-size:16px;line-height:24px;color:#444444;">${esc(subheadline)}</p>
                </td>
              </tr>
            </tbody>
          </table>

          <!-- Warm Stripo #FFE8C9 Security Vault Card -->
          <table bgcolor="#FFE8C9" align="center" cellpadding="0" cellspacing="0" class="es-content-body" role="none" style="border-spacing:0px;background-color:#FFE8C9;width:600px;margin-top:18px;border-radius:6px;">
            <tbody>
              <tr>
                <td align="center" style="padding:28px 34px 16px;">
                  <p style="Margin:0 0 22px;font-family:${BODY_FONT};font-size:15px;line-height:23px;color:#333333;">${esc(bodyText)}</p>
                  <table cellpadding="0" cellspacing="0" width="100%" bgcolor="#FED7A6" role="presentation" style="max-width:420px;margin:0 auto;border:2px solid ${accent};background-color:#FED7A6;border-radius:5px;border-collapse:separate;">
                    <tbody>
                      <tr>
                        <td align="center" style="padding:22px 16px;">
                          <span style="display:block;font-family:${BODY_FONT};font-size:11px;font-weight:bold;letter-spacing:0.18em;color:#402218;text-transform:uppercase;margin-bottom:8px;">One-Time Verification Code</span>
                          <span class="ee-otp-digits" style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:40px;font-weight:bold;letter-spacing:10px;color:${accent};">${esc(code)}</span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </td>
              </tr>
              <tr>
                <td align="center" style="padding:12px 34px 30px;">
                  <span class="es-button-border" style="border-style:solid;border-color:${accent};background:${accent};border-width:0px;display:inline-block;border-radius:5px;">
                    <a href="${esc(ctaUrl)}" target="_blank" class="es-button" style="mso-style-priority:100 !important;text-decoration:none !important;color:#FFFFFF;font-size:17px;font-weight:normal;padding:16px 36px;display:inline-block;background:${accent};border-radius:5px;font-family:${BTN_FONT};line-height:22px;">${esc(ctaText)}</a>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>

          <table bgcolor="#FFFFFF" align="center" cellpadding="0" cellspacing="0" class="es-footer-body" role="none" style="border-spacing:0px;background-color:#FFFFFF;width:600px;">
            <tbody>
              <tr>
                <td align="center" style="padding:22px 30px 10px;">
                  <table border="0" width="85%" cellpadding="0" cellspacing="0" role="presentation" style="margin-bottom:16px;">
                    <tbody><tr><td style="border-bottom:2px solid #666666;height:0px;font-size:0;line-height:0;">&nbsp;</td></tr></tbody>
                  </table>
                  <p style="Margin:0 0 8px;font-family:${BODY_FONT};font-size:12.5px;line-height:19px;color:#333333;">${esc(footerTip)}</p>
                  <p style="Margin:0;font-family:${BODY_FONT};font-size:12px;color:#666666;">${esc(vars.brandName)} Security Desk &middot; Automated Verification Message</p>
                </td>
              </tr>
            </tbody>
          </table>

        </td>
      </tr>
    </tbody>
  </table>
</div>
</body>
</html>`;

    const text = `${headline}\n${subheadline}\n\nYour 6-digit code: ${code}\n\n${bodyText}\n${footerTip}\nOpen portal: ${ctaUrl}`;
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
