import type { Lang } from './lang';
import { VI_FIELD_OVERRIDE, VI_SCHEMA, VI_CATEGORIES } from './vi-schema';

type Pair = { en: string; vi: string };

/** Every fixed string on the vendor claim page and its API answers. {name} style slots are filled by msg(). */
const STRINGS = {
  // Chrome
  skip: { en: 'Skip to main content', vi: 'Chuyển đến nội dung chính' },
  langLabel: { en: 'Language', vi: 'Ngôn ngữ' },
  langGroup: { en: 'Choose language', vi: 'Chọn ngôn ngữ' },
  footerHelp: { en: 'Need help? Email', vi: 'Cần hỗ trợ? Gửi email đến' },
  eyebrow: { en: 'For wedding businesses in Vietnam', vi: 'Dành cho doanh nghiệp cưới tại Việt Nam' },
  pageTitle: { en: 'Claim your listing', vi: 'Xác nhận hồ sơ của bạn' },
  pageTitleVendor: { en: 'Claim your listing: {name}', vi: 'Xác nhận hồ sơ: {name}' },
  pageDescription: { en: 'Claim and update your free Vows in Vietnam listing.', vi: 'Xác nhận và cập nhật hồ sơ miễn phí của bạn trên Vows in Vietnam.' },
  // Link states
  invalidTitle: { en: 'This link is not valid.', vi: 'Liên kết này không hợp lệ.' },
  invalidBody: { en: 'The link may have been copied incompletely, or it has been replaced by a newer one.', vi: 'Liên kết có thể đã bị sao chép thiếu, hoặc đã được thay bằng một liên kết mới hơn.' },
  expiredTitle: { en: 'This link has expired.', vi: 'Liên kết này đã hết hạn.' },
  expiredBody: { en: 'Claim links last 30 days. We are happy to send you a fresh one.', vi: 'Liên kết có hiệu lực trong 30 ngày. Chúng tôi sẵn lòng gửi cho bạn một liên kết mới.' },
  usedTitle: { en: 'This listing has already been claimed.', vi: 'Hồ sơ này đã được xác nhận.' },
  usedBody: { en: 'Thank you. Your details are with our team for review. If you need to change something, just let us know.', vi: 'Cảm ơn bạn. Thông tin của bạn đã được chuyển đến đội ngũ của chúng tôi để xem xét. Nếu cần thay đổi, vui lòng cho chúng tôi biết.' },
  unavailableTitle: { en: 'The form is not available right now.', vi: 'Biểu mẫu hiện chưa sử dụng được.' },
  unavailableBody: { en: 'Please try again in a few minutes.', vi: 'Vui lòng thử lại sau vài phút.' },
  stateHelp: { en: 'Email {email} or reply to the message we sent you, and we will sort it out.', vi: 'Hãy gửi email đến {email} hoặc trả lời tin nhắn chúng tôi đã gửi, chúng tôi sẽ hỗ trợ bạn.' },
  // Intro
  heading: { en: 'Claim your free listing', vi: 'Xác nhận hồ sơ miễn phí của bạn' },
  lead: { en: 'Check the details couples from Australia will see, fix anything that is wrong, and tell us a little more about what you offer.', vi: 'Vui lòng kiểm tra thông tin mà các cặp đôi từ Úc sẽ nhìn thấy, chỉnh sửa nếu có sai sót và cho chúng tôi biết thêm về dịch vụ của bạn.' },
  note: { en: 'Listing is free. We review every update before it goes live, usually within a few days. Fields marked * are required.', vi: 'Đăng hồ sơ hoàn toàn miễn phí. Chúng tôi xem xét mọi cập nhật trước khi hiển thị, thường trong vài ngày. Các mục có dấu * là bắt buộc.' },
  // Business
  legendBusiness: { en: 'Your business', vi: 'Doanh nghiệp của bạn' },
  businessName: { en: 'Business name', vi: 'Tên doanh nghiệp' },
  whatDoYouDo: { en: 'What do you do?', vi: 'Bạn kinh doanh lĩnh vực nào?' },
  chooseCategory: { en: 'Choose a category…', vi: 'Chọn lĩnh vực…' },
  describe: { en: 'Describe your business for couples', vi: 'Giới thiệu doanh nghiệp của bạn với các cặp đôi' },
  describeHint: { en: 'Two or three short paragraphs in English. What makes you a good fit for a destination wedding?', vi: 'Hai hoặc ba đoạn ngắn, tốt nhất bằng tiếng Anh vì các cặp đôi đến từ Úc. Điều gì khiến bạn phù hợp với một đám cưới tại điểm đến?' },
  // Where
  legendWhere: { en: 'Where you work and who couples talk to', vi: 'Khu vực hoạt động và người trao đổi với cặp đôi' },
  choose: { en: 'Choose…', vi: 'Chọn…' },
  startingPrice: { en: 'Starting price', vi: 'Giá khởi điểm' },
  priceExample: { en: 'e.g. 15,000,000', vi: 'vd. 15.000.000' },
  priceExampleOther: { en: 'e.g. 1,500', vi: 'vd. 1.500' },
  priceCurrencyLabel: { en: 'Starting price currency', vi: 'Đơn vị tiền tệ của giá khởi điểm' },
  priceHint: { en: 'The lowest price a couple can expect to pay. VND is the default; you can switch to AUD or USD. Couples in Australia see the price converted to AUD.', vi: 'Mức giá thấp nhất mà cặp đôi có thể phải trả. Mặc định là VND; bạn có thể đổi sang AUD hoặc USD. Các cặp đôi tại Úc sẽ thấy giá được quy đổi sang AUD.' },
  priceAudHint: { en: 'Couples in Australia will see about {aud}.', vi: 'Các cặp đôi tại Úc sẽ thấy khoảng {aud}.' },
  amount: { en: 'Amount', vi: 'Số tiền' },
  min: { en: 'Min', vi: 'Tối thiểu' },
  max: { en: 'Max', vi: 'Tối đa' },
  minimumSuffix: { en: 'minimum', vi: 'tối thiểu' },
  maximumSuffix: { en: 'maximum', vi: 'tối đa' },
  currencySuffix: { en: 'currency', vi: 'đơn vị tiền tệ' },
  yes: { en: 'Yes', vi: 'Có' },
  no: { en: 'No', vi: 'Không' },
  // Contact
  legendContact: { en: 'How couples reach you', vi: 'Cách cặp đôi liên hệ với bạn' },
  contactHint: { en: 'At least one of email, WhatsApp, Zalo or phone is required.', vi: 'Cần ít nhất một cách liên hệ: email, WhatsApp, Zalo hoặc số điện thoại.' },
  email: { en: 'Email', vi: 'Email' },
  whatsapp: { en: 'WhatsApp (with +84)', vi: 'WhatsApp (kèm +84)' },
  zalo: { en: 'Zalo number or ID', vi: 'Số điện thoại hoặc ID Zalo' },
  phone: { en: 'Phone', vi: 'Số điện thoại' },
  instagram: { en: 'Instagram', vi: 'Instagram' },
  instagramPh: { en: '@yourstudio', vi: '@tenthuonghieu' },
  facebook: { en: 'Facebook', vi: 'Facebook' },
  website: { en: 'Website', vi: 'Website' },
  websitePh: { en: 'https://yourbusiness.com', vi: 'https://website-cua-ban.com' },
  // Category sections
  servicesLegend: { en: '{cat}: your services', vi: '{cat}: dịch vụ của bạn' },
  moreDetails: { en: 'More {cat} details (optional)', vi: 'Thêm thông tin về {cat} (không bắt buộc)' },
  legendInternational: { en: 'Working with international couples', vi: 'Làm việc với các cặp đôi quốc tế' },
  pricingPolicies: { en: 'Pricing, payments and policies (optional)', vi: 'Giá, thanh toán và chính sách (không bắt buộc)' },
  // Confirm
  legendConfirm: { en: 'Confirm', vi: 'Xác nhận' },
  terms: { en: 'I agree to the listing terms: listing is free, Vows in Vietnam is not my agent, and I can ask for changes or removal at any time. *', vi: 'Tôi đồng ý với điều khoản đăng hồ sơ: đăng hồ sơ miễn phí, Vows in Vietnam không phải là đại diện của tôi, và tôi có thể yêu cầu chỉnh sửa hoặc gỡ hồ sơ bất cứ lúc nào. *' },
  consent: { en: 'Couples and Vows in Vietnam may contact me about weddings. *', vi: 'Các cặp đôi và Vows in Vietnam có thể liên hệ với tôi về các đám cưới. *' },
  submit: { en: 'Submit for review', vi: 'Gửi để xét duyệt' },
  sending: { en: 'Sending…', vi: 'Đang gửi…' },
  doneTitle: { en: 'Thank you. Your details are in.', vi: 'Cảm ơn bạn. Chúng tôi đã nhận được thông tin.' },
  doneBody: { en: "Our team will review them and let you know when your listing is updated. You don't need to do anything else.", vi: 'Đội ngũ của chúng tôi sẽ xem xét và thông báo cho bạn khi hồ sơ được cập nhật. Bạn không cần làm thêm gì nữa.' },
  // Client-side and API errors
  errUsed: { en: 'This link has already been used. If that was not you, email {email}.', vi: 'Liên kết này đã được sử dụng. Nếu không phải bạn, vui lòng gửi email đến {email}.' },
  errExpired: { en: 'This link has expired. Email {email} for a new one.', vi: 'Liên kết này đã hết hạn. Vui lòng gửi email đến {email} để nhận liên kết mới.' },
  errGeneric: { en: 'Something went wrong. Please try again.', vi: 'Đã có lỗi xảy ra. Vui lòng thử lại.' },
  errNetwork: { en: 'We could not reach the server. Check your connection and try again.', vi: 'Không thể kết nối đến máy chủ. Hãy kiểm tra kết nối mạng và thử lại.' },
  errWebsite: { en: 'Enter a valid website address, like https://yourbusiness.com (or leave it blank).', vi: 'Hãy nhập địa chỉ website hợp lệ, ví dụ https://website-cua-ban.com (hoặc để trống).' },
  errRate: { en: 'Too many attempts. Please wait a few minutes and try again.', vi: 'Bạn đã thử quá nhiều lần. Vui lòng chờ vài phút rồi thử lại.' },
  errUnavailable: { en: 'The form is not available right now.', vi: 'Biểu mẫu hiện chưa sử dụng được.' },
  errUnreadable: { en: 'The form could not be read. Please try again.', vi: 'Không đọc được biểu mẫu. Vui lòng thử lại.' },
  errCheck: { en: 'We could not check your answers. Please try again.', vi: 'Chúng tôi chưa kiểm tra được các câu trả lời của bạn. Vui lòng thử lại.' },
  errCheckAnswers: { en: 'Please check your answers: {detail}', vi: 'Vui lòng kiểm tra lại các câu trả lời: {detail}' },
  errSave: { en: 'Your details could not be saved. Please try again.', vi: 'Chưa lưu được thông tin của bạn. Vui lòng thử lại.' },
  errCategory: { en: 'Choose the category that best describes your business.', vi: 'Hãy chọn lĩnh vực mô tả đúng nhất doanh nghiệp của bạn.' },
  errName: { en: 'Business name is required.', vi: 'Vui lòng nhập tên doanh nghiệp.' },
  errEmail: { en: 'Enter a valid email address.', vi: 'Hãy nhập địa chỉ email hợp lệ.' },
  errContact: { en: 'Give at least one way for couples to reach you (email, WhatsApp, Zalo or phone).', vi: 'Hãy cung cấp ít nhất một cách để cặp đôi liên hệ với bạn (email, WhatsApp, Zalo hoặc số điện thoại).' },
  errRegion: { en: 'Choose at least one place you work in.', vi: 'Hãy chọn ít nhất một nơi bạn nhận làm đám cưới.' },
  errFluency: { en: 'Tell couples how comfortable your main contact is with English.', vi: 'Hãy cho cặp đôi biết người liên hệ chính của bạn sử dụng tiếng Anh tốt đến mức nào.' },
  errPriceNumber: { en: 'Starting price must be a number.', vi: 'Giá khởi điểm phải là một con số.' },
  errPriceCurrency: { en: 'Choose AUD, VND or USD for your starting price.', vi: 'Hãy chọn VND, AUD hoặc USD cho giá khởi điểm.' },
  errTerms: { en: 'Please accept the listing terms to continue.', vi: 'Vui lòng đồng ý với điều khoản đăng hồ sơ để tiếp tục.' },
  errConsent: { en: 'Please confirm couples and Vows in Vietnam may contact you.', vi: 'Vui lòng xác nhận rằng các cặp đôi và Vows in Vietnam có thể liên hệ với bạn.' },
  errTooMany: { en: 'Too many fields were sent.', vi: 'Biểu mẫu có quá nhiều mục.' },
  errUnknownField: { en: 'An unknown field was sent ({key}). Please refresh the page.', vi: 'Biểu mẫu có mục không xác định ({key}). Vui lòng tải lại trang.' },
  fYesNo: { en: '{label}: choose yes or no.', vi: '{label}: hãy chọn Có hoặc Không.' },
  fNumber: { en: '{label} must be a number.', vi: '{label} phải là một con số.' },
  fRange: { en: '{label} is out of range.', vi: '{label} nằm ngoài khoảng cho phép.' },
  fEmail: { en: '{label} must be an email address.', vi: '{label} phải là địa chỉ email.' },
  fChooseOne: { en: '{label}: choose one option.', vi: '{label}: hãy chọn một mục.' },
  fOptionGone: { en: '{label}: that option is not available.', vi: '{label}: lựa chọn này không có sẵn.' },
  fChooseList: { en: '{label}: choose from the list.', vi: '{label}: hãy chọn trong danh sách.' },
  fOptionsGone: { en: '{label}: one of those options is not available.', vi: '{label}: một trong các lựa chọn không có sẵn.' },
  fRangeNeeds: { en: '{label} needs a minimum and/or maximum.', vi: '{label} cần có giá trị tối thiểu và/hoặc tối đa.' },
  fRangeNumbers: { en: '{label} must use numbers.', vi: '{label} phải dùng số.' },
  fRangeOrder: { en: '{label}: minimum is above maximum.', vi: '{label}: giá trị tối thiểu lớn hơn giá trị tối đa.' },
  fCurrencyNeeds: { en: '{label} needs an amount and currency.', vi: '{label} cần có số tiền và đơn vị tiền tệ.' },
  fCurrencyMin: { en: '{label} must be 0 or more.', vi: '{label} phải từ 0 trở lên.' },
  fCurrencyChoose: { en: '{label}: choose AUD, VND or USD.', vi: '{label}: hãy chọn VND, AUD hoặc USD.' },
  fUnknownType: { en: '{label} has an unknown type.', vi: '{label} có kiểu dữ liệu không xác định.' },
} satisfies Record<string, Pair>;

export type UiKey = keyof typeof STRINGS;

export function msg(lang: Lang, key: UiKey, vars: Record<string, string> = {}): string {
  const raw = STRINGS[key][lang];
  return raw.replace(/\{(\w+)\}/g, (_, name: string) => vars[name] ?? '');
}

/** Translate text that comes from the database (labels, options, help text). Falls back to the English text. */
export function trSchema(lang: Lang, text: string | null | undefined, fieldKey?: string): string {
  if (!text) return '';
  if (lang === 'en') return text;
  return (fieldKey ? VI_FIELD_OVERRIDE[fieldKey + '|' + text] : undefined) ?? VI_SCHEMA[text] ?? text;
}

export function trCategory(lang: Lang, key: string, englishLabel: string): string {
  return lang === 'vi' ? VI_CATEGORIES[key] ?? englishLabel : englishLabel;
}

/** The strings the browser script needs, sent as JSON next to the form. */
export function clientStrings(lang: Lang): Record<string, string> {
  const keys: UiKey[] = ['submit', 'sending', 'errUsed', 'errExpired', 'errGeneric', 'errNetwork', 'errWebsite', 'priceExample', 'priceExampleOther', 'priceAudHint'];
  return Object.fromEntries(keys.map((k) => [k, STRINGS[k][lang]]));
}
