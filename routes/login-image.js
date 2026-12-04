const express = require('express');
const router = express.Router();

const PER_PAGE = 30;
const TOP_PICK_POOL = 8;
const SLOT_DURATION_MS = 2 * 60 * 60 * 1000;
const VN_OFFSET_MS = 7 * 3600 * 1000;
const RETRY_DELAY_MS = 30 * 60 * 1000;
const DETAIL_TIMEOUT_MS = 2500;
const MAX_DETAIL_CHECK = 6;
const DETAIL_BATCH_SIZE = 3;

let cache = { slot: -1, data: null };
let unsplashDisabled = false;
let retryAt = 0;

// Danh mục địa điểm Việt Nam và quốc tế có sẵn lời giới thiệu tiếng Việt chuẩn.
const DIA_DIEM_GIOI_THIEU = [
  // Việt Nam
  {
    name: 'Thành phố Hồ Chí Minh',
    inRotation: true,
    keywords: ['ho chi minh', 'saigon', 'sai gon', 'hcmc', 'landmark 81', 'bitexco'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Sài Gòn rực rỡ ánh đèn bên dòng sông đêm',
    query: 'ho chi minh city skyline night aerial',
    intro: 'Trung tâm kinh tế năng động bậc nhất Việt Nam với đường chân trời hiện đại, những tòa tháp lung linh ánh đèn và nhịp sống không ngừng nghỉ.'
  },
  {
    name: 'Vịnh Hạ Long',
    inRotation: true,
    keywords: ['ha long', 'halong'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Kỳ quan huyền ảo giữa làn nước xanh ngọc',
    query: 'ha long bay aerial emerald water sunset',
    intro: 'Di sản thiên nhiên thế giới với hàng nghìn đảo đá vôi kỳ vĩ nhô lên giữa làn nước xanh ngọc trong ánh hoàng hôn rực rỡ.'
  },
  {
    name: 'Hội An',
    inRotation: true,
    keywords: ['hoi an', 'hoian', 'thu bon'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Phố cổ lung linh trong ánh đèn lồng vàng',
    query: 'hoi an lantern night river vietnam',
    intro: 'Phố cổ ven sông Hoài với những mái ngói rêu phong, dãy đèn lồng rực rỡ về đêm và nét văn hóa giao thoa tinh tế.'
  },
  {
    name: 'Ninh Bình',
    inRotation: true,
    keywords: ['ninh binh', 'tam coc', 'trang an', 'hang mua', 'bai dinh'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Tuyệt tác núi non sông nước lúc bình minh',
    query: 'ninh binh tam coc aerial misty sunrise',
    intro: 'Vùng đất Tràng An, Tam Cốc với những dãy núi đá vôi trùng điệp soi bóng xuống dòng sông uốn lượn trong sương sớm.'
  },
  {
    name: 'Đà Nẵng',
    inRotation: true,
    keywords: ['da nang', 'danang', 'dragon bridge', 'cau rong', 'ba na', 'golden bridge', 'my khe', 'son tra'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Thành phố biển hiện đại và cầu Rồng rực sáng',
    query: 'da nang dragon bridge night skyline',
    intro: 'Thành phố đáng sống bên bờ biển miền Trung, nổi bật với những cây cầu biểu tượng và bãi biển trải dài.'
  },
  {
    name: 'Sa Pa',
    inRotation: true,
    keywords: ['sapa', 'sa pa', 'fansipan', 'muong hoa', 'lao cai'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Biển mây bồng bềnh trên ruộng bậc thang',
    query: 'sapa terraced rice fields clouds sunrise',
    intro: 'Thị trấn trong sương giữa dãy Hoàng Liên Sơn, nơi những thửa ruộng bậc thang vàng óng hòa quyện cùng biển mây đại ngàn.'
  },
  {
    name: 'Phú Quốc',
    inRotation: true,
    keywords: ['phu quoc', 'phuquoc'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Hoàng hôn tím biếc trên đảo ngọc phương Nam',
    query: 'phu quoc island tropical sunset ocean',
    intro: 'Đảo ngọc với bờ cát trắng mịn, làn nước trong xanh màu ngọc bích và những buổi chiều hoàng hôn ngoạn mục.'
  },
  {
    name: 'Đà Lạt',
    inRotation: true,
    keywords: ['da lat', 'dalat', 'xuan huong', 'lam dong'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Đồi thông sương mờ và ánh nắng ban mai',
    query: 'da lat pine forest misty morning lake',
    intro: 'Thành phố ngàn hoa trên cao nguyên xanh mát, nổi tiếng với rừng thông bạt ngàn, mặt hồ phẳng lặng và không gian yên bình.'
  },
  {
    name: 'Hà Nội',
    inRotation: true,
    keywords: ['hanoi', 'ha noi', 'hoan kiem', 'west lake', 'ho tay', 'thuyen quang', 'long bien'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Nét thanh lịch nghìn năm bên Hồ Tây hoàng hôn',
    query: 'hanoi west lake sunset skyline',
    intro: 'Thủ đô nghìn năm văn hiến với mặt hồ lộng gió, chiều tà rực rỡ và sự giao hòa giữa kiến trúc cổ kính cùng nhịp sống hiện đại.'
  },
  {
    name: 'Huế',
    inRotation: true,
    keywords: ['hue vietnam', 'hue city', 'imperial city', 'perfume river', 'song huong', 'thua thien', 'thanh pho hue', 'co do hue'],
    locationKeywords: ['hue'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Cố đô trầm mặc soi bóng dòng sông Hương',
    query: 'hue imperial city vietnam sunset river',
    intro: 'Cố đô triều Nguyễn bên dòng sông Hương thơ mộng, lưu giữ vẻ đẹp uy nghi của kiến trúc cung đình và nét thanh tao sâu lắng.'
  },
  {
    name: 'Hà Giang',
    inRotation: true,
    keywords: ['ha giang', 'hagiang', 'ma pi leng', 'dong van', 'meo vac', 'quan ba', 'hoang su phi', 'nho que'],
    countryKeywords: ['vietnam', 'viet nam'],
    headline: 'Cung đèo hùng vĩ giữa núi đá chạm mây',
    query: 'ha giang mountain pass vietnam aerial',
    intro: 'Miền đá nở hoa nơi địa đầu Tổ quốc với những cung đường uốn lượn ngoạn mục giữa núi non trùng điệp.'
  },

  // Quốc tế
  {
    name: 'London, Anh',
    inRotation: true,
    keywords: ['london', 'tower bridge', 'big ben', 'thames', 'westminster'],
    countryKeywords: ['united kingdom', 'uk', 'england', 'great britain', 'britain'],
    headline: 'London cổ kính và nhịp sống hiện đại bên sông Thames',
    query: 'london tower bridge sunset skyline',
    intro: 'Thủ đô nước Anh nổi bật với cầu Tháp London, tháp đồng hồ Big Ben và sự giao thoa giữa di sản hoàng gia cùng kiến trúc đương đại.'
  },
  {
    name: 'Roma, Ý',
    inRotation: true,
    keywords: ['rome', 'roma', 'colosseum', 'vatican', 'trevi', 'pantheon'],
    countryKeywords: ['italy', 'italia'],
    headline: 'Thành phố vĩnh hằng rực rỡ trong ánh chiều tà',
    query: 'rome italy colosseum sunset skyline',
    intro: 'Kinh đô nghệ thuật và lịch sử hàng nghìn năm với đấu trường La Mã cổ đại, những quảng trường đá lát cổ kính và nét đẹp vượt thời gian.'
  },
  {
    name: 'Bangkok, Thái Lan',
    inRotation: true,
    keywords: ['bangkok', 'krung thep', 'chao phraya', 'wat arun', 'wat pho'],
    countryKeywords: ['thailand'],
    headline: 'Bangkok rực sáng sắc vàng bên dòng Chao Phraya',
    query: 'bangkok skyline wat arun sunset',
    intro: 'Thủ đô sôi động của Thái Lan với những ngôi chùa dát vàng uy nghiêm, dòng sông Chao Phraya thơ mộng và đường chân trời hiện đại.'
  },
  {
    name: 'Paris, Pháp',
    inRotation: true,
    keywords: ['paris', 'eiffel', 'seine', 'louvre', 'montmartre', 'champs elysees'],
    countryKeywords: ['france'],
    headline: 'Kinh đô ánh sáng thanh lịch bên dòng sông Seine',
    query: 'paris eiffel tower golden hour skyline',
    intro: 'Thành phố biểu tượng của nghệ thuật và kiến trúc châu Âu với tháp Eiffel kiêu hãnh, đại lộ rợp bóng cây và những góc phố lãng mạn.'
  },
  {
    name: 'Tokyo, Nhật Bản',
    inRotation: true,
    keywords: ['tokyo', 'shibuya', 'shinjuku', 'tokyo tower', 'skytree', 'asakusa'],
    countryKeywords: ['japan'],
    headline: 'Tokyo rực rỡ giữa truyền thống và tương lai',
    query: 'tokyo skyline twilight mount fuji',
    intro: 'Siêu đô thị hàng đầu châu Á với đường chân trời rực sáng ánh đèn, nhịp sống chuẩn mực và nét tinh tế văn hóa Nhật Bản.'
  },
  {
    name: 'Kyoto, Nhật Bản',
    inRotation: false,
    keywords: ['kyoto', 'fushimi inari', 'arashiyama', 'gion', 'kiyomizu'],
    countryKeywords: ['japan'],
    headline: 'Kyoto trầm mặc trong sắc lá và mái chùa cổ',
    query: 'kyoto temple autumn pagoda sunset',
    intro: 'Cố đô Nhật Bản lưu giữ hàng trăm ngôi đền cổ kính, những khu vườn thiền tĩnh lặng và vẻ đẹp truyền thống thanh tao.'
  },
  {
    name: 'Singapore',
    inRotation: true,
    keywords: ['singapore', 'marina bay', 'gardens by the bay', 'merlion'],
    countryKeywords: ['singapore'],
    headline: 'Đảo quốc sư tử xanh mát và hiện đại bên vịnh Marina',
    query: 'singapore marina bay skyline twilight',
    intro: 'Trung tâm tài chính và đổi mới hàng đầu Đông Nam Á với kiến trúc tương lai ấn tượng hòa quyện cùng không gian đô thị xanh bền vững.'
  },
  {
    name: 'New York, Mỹ',
    inRotation: false,
    keywords: ['new york', 'manhattan', 'brooklyn', 'nyc', 'empire state', 'central park'],
    countryKeywords: ['united states', 'usa', 'us', 'united states of america'],
    headline: 'Đường chân trời Manhattan kiêu hãnh lúc hoàng hôn',
    query: 'new york manhattan skyline sunset',
    intro: 'Trung tâm tài chính toàn cầu với những tòa nhà chọc trời biểu tượng, cầu Brooklyn lịch sử và nhịp sống năng động suốt ngày đêm.'
  },
  {
    name: 'Sydney, Úc',
    inRotation: false,
    keywords: ['sydney', 'opera house', 'harbour bridge', 'bondi'],
    countryKeywords: ['australia'],
    headline: 'Nhà hát Con Sò rạng rỡ bên vịnh cảng Sydney',
    query: 'sydney opera house harbour sunset',
    intro: 'Thành phố cảng nổi tiếng nước Úc với nhà hát Opera Sydney biểu tượng, làn nước xanh thẳm và bầu không khí phóng khoáng.'
  },
  {
    name: 'Santorini, Hy Lạp',
    inRotation: false,
    keywords: ['santorini', 'oia', 'fira', 'cyclades'],
    countryKeywords: ['greece'],
    headline: 'Sắc trắng Địa Trung Hải giữa biển Aegean xanh thẳm',
    query: 'santorini oia sunset greece',
    intro: 'Hòn đảo nổi tiếng với những mái vòm xanh lam, dãy nhà trắng men theo vách đá và khoảnh khắc hoàng hôn ngoạn mục trên biển.'
  },
  {
    name: 'Venice, Ý',
    inRotation: false,
    keywords: ['venice', 'venezia', 'grand canal', 'san marco', 'rialto'],
    countryKeywords: ['italy', 'italia'],
    headline: 'Thành phố kênh đào thơ mộng trong ánh nắng vàng',
    query: 'venice grand canal sunset italy',
    intro: 'Đô thị di sản trên mặt nước với mạng lưới kênh đào uốn lượn, kiến trúc Phục hưng tinh xảo và vẻ đẹp lãng mạn đặc trưng.'
  },
  {
    name: 'Barcelona, Tây Ban Nha',
    inRotation: false,
    keywords: ['barcelona', 'sagrada familia', 'catalonia', 'gaudi'],
    countryKeywords: ['spain'],
    headline: 'Sắc màu kiến trúc Gaudí bên bờ Địa Trung Hải',
    query: 'barcelona aerial sunset spain',
    intro: 'Thành phố nghệ thuật và sáng tạo bậc nhất Tây Ban Nha với những công trình kiến trúc độc đáo cùng bờ biển nắng ấm.'
  },
  {
    name: 'Seoul, Hàn Quốc',
    inRotation: false,
    keywords: ['seoul', 'namsan', 'han river', 'gyeongbokgung', 'gangnam'],
    countryKeywords: ['south korea', 'korea', 'republic of korea'],
    headline: 'Seoul năng động bên dòng sông Hàn lộng gió',
    query: 'seoul skyline sunset han river',
    intro: 'Thủ đô hiện đại của Hàn Quốc, nơi cung điện cổ kính hòa nhịp cùng những khu đô thị sầm uất và công nghệ tiên phong.'
  },
  {
    name: 'Dubai, UAE',
    inRotation: false,
    keywords: ['dubai', 'burj khalifa', 'palm jumeirah', 'marina'],
    countryKeywords: ['united arab emirates', 'uae'],
    headline: 'Đường chân trời kỳ vĩ vươn cao giữa sa mạc',
    query: 'dubai skyline twilight burj khalifa',
    intro: 'Biểu tượng kiến trúc tương lai của Trung Đông với những tòa tháp chọc trời ấn tượng và không gian đô thị xa hoa.'
  },
  {
    name: 'Amsterdam, Hà Lan',
    inRotation: false,
    keywords: ['amsterdam', 'keizersgracht', 'prinsengracht', 'jordaan'],
    countryKeywords: ['netherlands', 'holland', 'the netherlands'],
    headline: 'Phố kênh đào yên bình dưới ánh nắng chiều châu Âu',
    query: 'amsterdam canals sunset netherlands',
    intro: 'Thủ đô Hà Lan duyên dáng với những dãy nhà cổ soi bóng xuống dòng kênh xanh, hàng cây rợp mát và nhịp sống thư thái.'
  },
  {
    name: 'Istanbul, Thổ Nhĩ Kỳ',
    inRotation: false,
    keywords: ['istanbul', 'bosphorus', 'hagia sophia', 'galata'],
    countryKeywords: ['turkey', 'turkiye'],
    headline: 'Giao lộ Á - Âu rực rỡ bên eo biển Bosphorus',
    query: 'istanbul bosphorus sunset skyline',
    intro: 'Thành phố giao thoa hai châu lục với những mái vòm lịch sử, eo biển Bosphorus thơ mộng và bản sắc văn hóa độc đáo.'
  },
  {
    name: 'Prague, Séc',
    inRotation: false,
    keywords: ['prague', 'praha', 'charles bridge', 'vltava'],
    countryKeywords: ['czech republic', 'czechia'],
    headline: 'Thành phố trăm tháp cổ tích bên dòng sông Vltava',
    query: 'prague old town charles bridge sunrise',
    intro: 'Trái tim châu Âu với cầu Charles cổ kính, những mái ngói đỏ trầm ấm và kiến trúc Gothic tráng lệ.'
  },
  {
    name: 'Thụy Sĩ',
    inRotation: false,
    keywords: ['switzerland', 'zermatt', 'interlaken', 'lauterbrunnen', 'grindelwald', 'lucerne', 'zurich', 'geneva', 'matterhorn'],
    countryKeywords: ['switzerland'],
    headline: 'Thung lũng xanh ngọc giữa dãy Alps phủ tuyết',
    query: 'switzerland alps lake mountain morning',
    intro: 'Xứ sở đồng hồ và những dãy núi Alps hùng vĩ, nổi tiếng với hồ nước trong vắt, không khí trong lành và sự chuẩn mực tinh tế.'
  }
];

const DESTINATIONS = DIA_DIEM_GIOI_THIEU.filter(d => d.inRotation);

const TEN_QUOC_GIA_VI = {
  vietnam: 'Việt Nam',
  'viet nam': 'Việt Nam',
  thailand: 'Thái Lan',
  'united kingdom': 'Anh',
  uk: 'Anh',
  england: 'Anh',
  'great britain': 'Anh',
  britain: 'Anh',
  italy: 'Ý',
  italia: 'Ý',
  france: 'Pháp',
  japan: 'Nhật Bản',
  'united states': 'Mỹ',
  'united states of america': 'Mỹ',
  usa: 'Mỹ',
  us: 'Mỹ',
  australia: 'Úc',
  greece: 'Hy Lạp',
  spain: 'Tây Ban Nha',
  'south korea': 'Hàn Quốc',
  korea: 'Hàn Quốc',
  'republic of korea': 'Hàn Quốc',
  singapore: 'Singapore',
  switzerland: 'Thụy Sĩ',
  netherlands: 'Hà Lan',
  'the netherlands': 'Hà Lan',
  holland: 'Hà Lan',
  turkey: 'Thổ Nhĩ Kỳ',
  turkiye: 'Thổ Nhĩ Kỳ',
  'czech republic': 'Séc',
  czechia: 'Séc',
  germany: 'Đức',
  canada: 'Canada',
  indonesia: 'Indonesia',
  malaysia: 'Malaysia',
  china: 'Trung Quốc',
  taiwan: 'Đài Loan',
  'united arab emirates': 'UAE',
  uae: 'UAE',
  austria: 'Áo',
  norway: 'Na Uy',
  iceland: 'Iceland',
  portugal: 'Bồ Đào Nha',
  newzealand: 'New Zealand',
  'new zealand': 'New Zealand'
};

function chuanHoaVanBan(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function coTuKhoa(vanBan, tuKhoaList) {
  if (!vanBan || !tuKhoaList || !tuKhoaList.length) return false;
  return tuKhoaList.some(kw => {
    const k = chuanHoaVanBan(kw);
    return k && new RegExp(`(^| )${k}( |$)`).test(vanBan);
  });
}

function dichQuocGia(country) {
  const raw = String(country || '').trim();
  if (!raw) return '';
  const norm = chuanHoaVanBan(raw);
  return TEN_QUOC_GIA_VI[norm] || raw;
}

function lamSachTenDiaDiem(loc, rawCountry) {
  const city = String(loc.city || '').trim();
  const rawPlace = String(loc.name || loc.title || '').trim();
  if (city) return city;
  if (!rawPlace) return '';
  if (!rawCountry) return rawPlace;

  const countryNorm = chuanHoaVanBan(rawCountry);
  const parts = rawPlace.split(',').map(s => s.trim()).filter(Boolean);
  const filtered = parts.filter(part => chuanHoaVanBan(part) !== countryNorm);
  return filtered.length ? filtered.join(', ') : rawPlace;
}

// Chỉ xác định địa điểm từ photo.location (dữ liệu geotag của Unsplash), tuyệt đối không đoán từ tags/slug/mô tả.
function timDiaDiemTheoAnh(photo) {
  const loc = photo?.location || {};
  const rawCountry = String(loc.country || '').trim();
  const countryNorm = chuanHoaVanBan(rawCountry);
  const locText = chuanHoaVanBan([loc.name, loc.city, loc.title].filter(Boolean).join(' '));

  if (!locText) {
    return { dest: null, customLocation: '', country: '', fullLocation: '', verified: false };
  }

  const matched = DIA_DIEM_GIOI_THIEU.filter(d => {
    const keywordMatch = coTuKhoa(locText, d.keywords) || (d.locationKeywords && coTuKhoa(locText, d.locationKeywords));
    if (!keywordMatch) return false;
    if (countryNorm && d.countryKeywords && d.countryKeywords.length) {
      return coTuKhoa(countryNorm, d.countryKeywords);
    }
    return true;
  });

  if (matched.length === 1) {
    return {
      dest: matched[0],
      customLocation: '',
      country: dichQuocGia(rawCountry),
      fullLocation: matched[0].name,
      source: 'location',
      verified: true
    };
  }

  const customLocation = lamSachTenDiaDiem(loc, rawCountry);
  if (!customLocation) {
    return { dest: null, customLocation: '', country: '', fullLocation: '', verified: false };
  }

  const countryVi = dichQuocGia(rawCountry);
  const customNorm = chuanHoaVanBan(customLocation);
  const countryViNorm = chuanHoaVanBan(countryVi);
  const fullLocation = countryVi && !customNorm.includes(countryViNorm)
    ? `${customLocation}, ${countryVi}`
    : customLocation;

  return {
    dest: null,
    customLocation,
    country: countryVi,
    fullLocation,
    source: 'location',
    verified: true
  };
}

function taoNoiDungTheoDiaDiem(info) {
  if (!info || !info.verified) return null;
  if (info.dest) {
    return {
      name: info.dest.name,
      headline: info.dest.headline,
      intro: info.dest.intro
    };
  }
  if (!info.customLocation) return null;
  const fullLocation = info.fullLocation || info.customLocation;
  return {
    name: fullLocation,
    headline: `Vẻ đẹp đặc trưng của ${info.customLocation}`,
    intro: `Khoảnh khắc phong cảnh ghi lại tại ${fullLocation}, mang đến góc nhìn sống động và nguồn cảm hứng mới mẻ cho ngày làm việc.`
  };
}

function locUngVienTheoDiaDiem(photos, dest) {
  const list = Array.isArray(photos) ? [...photos] : [];
  list.sort((a, b) => Number(b.likes || 0) - Number(a.likes || 0));
  if (!dest) return list;

  const khopDung = [];
  const chuaRo = [];
  const noiKhac = [];

  for (const p of list) {
    const info = timDiaDiemTheoAnh(p);
    if (info.dest && info.dest.name === dest.name) khopDung.push(p);
    else if (!info.verified) chuaRo.push(p);
    else noiKhac.push(p);
  }

  // Nếu search đã có ảnh gắn đúng địa điểm thì ưu tiên dùng ngay; nếu chưa thì giữ ảnh chưa rõ location (để bước /photos/:id xác minh), rồi mới tới nơi khác.
  if (khopDung.length) return khopDung;
  return chuaRo.length ? [...chuaRo, ...noiKhac] : noiKhac;
}

async function fetchPhotoDetail(key, photo) {
  if (!photo?.id) return photo;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), DETAIL_TIMEOUT_MS) : null;
  try {
    const resp = await fetch('https://api.unsplash.com/photos/' + encodeURIComponent(photo.id), {
      headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' },
      signal: controller ? controller.signal : undefined
    });
    if (!resp.ok) return photo;
    const detail = await resp.json();
    return detail && detail.urls ? detail : photo;
  } catch (e) {
    return photo;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function getSlotInfo(now = Date.now()) {
  const vnNow = now + VN_OFFSET_MS;
  const slot = Math.floor(vnNow / SLOT_DURATION_MS);
  const nextSlotVnMs = (slot + 1) * SLOT_DURATION_MS;
  const remainingSec = Math.max(60, Math.floor((nextSlotVnMs - vnNow) / 1000));
  return { slot, remainingSec };
}

async function fetchFromUnsplash(key, slotNo) {
  const dest = DESTINATIONS[slotNo % DESTINATIONS.length];
  const params = new URLSearchParams({
    query: dest.query,
    orientation: 'landscape',
    order_by: 'relevant',
    per_page: String(PER_PAGE),
    page: '1',
    content_filter: 'high'
  });
  const resp = await fetch('https://api.unsplash.com/search/photos?' + params, {
    headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' }
  });
  if (!resp.ok) {
    const error = new Error('Unsplash request failed');
    error.status = resp.status;
    throw error;
  }
  const json = await resp.json();
  const valid = (json.results || []).filter(p => p.urls && p.urls.raw);
  if (!valid.length) throw new Error('Unsplash empty');

  // Ưu tiên ảnh ngang độ phân giải cao và được nhiều lượt thích nhất để tránh ảnh mờ hoặc bố cục xấu.
  const hiResLandscape = valid.filter(p => Number(p.width) >= 1600 && Number(p.width) > Number(p.height));
  const basePool = hiResLandscape.length ? hiResLandscape : valid;
  const pool = locUngVienTheoDiaDiem(basePool, dest);
  if (!pool.length) throw new Error('Unsplash no matching location');

  const topPool = pool.slice(0, Math.min(TOP_PICK_POOL, pool.length));
  const startIdx = Math.floor(slotNo / DESTINATIONS.length) % topPool.length;
  const candidates = [];
  for (let i = 0; i < Math.min(MAX_DETAIL_CHECK, topPool.length); i++) {
    candidates.push(topPool[(startIdx + i) % topPool.length]);
  }

  let selected = null;
  let selectedMeta = null;
  let fallbackVerified = null;

  for (let i = 0; i < candidates.length; i += DETAIL_BATCH_SIZE) {
    const batch = candidates.slice(i, i + DETAIL_BATCH_SIZE);
    const details = await Promise.all(batch.map(cand => fetchPhotoDetail(key, cand)));

    for (const detail of details) {
      const info = timDiaDiemTheoAnh(detail);
      if (!info.verified) continue;

      const meta = taoNoiDungTheoDiaDiem(info);
      if (!meta) continue;

      if (info.dest && info.dest.name === dest.name) {
        selected = detail;
        selectedMeta = meta;
        break;
      }

      if (!fallbackVerified) {
        fallbackVerified = { photo: detail, meta };
      }
    }

    if (selected) break;
  }

  if (!selected) {
    if (fallbackVerified) {
      selected = fallbackVerified.photo;
      selectedMeta = fallbackVerified.meta;
    } else {
      throw new Error('Unsplash location unverified');
    }
  }

  const photo = selected;
  const utm = '?utm_source=goldensign_erp&utm_medium=referral';
  return {
    url: photo.urls.raw + '&w=1920&q=85&fm=webp&fit=crop',
    label: selectedMeta.name,
    headline: selectedMeta.headline,
    intro: selectedMeta.intro,
    author: photo.user?.name || '',
    authorUrl: (photo.user?.links?.html || 'https://unsplash.com') + utm,
    sourceUrl: (photo.links?.html || 'https://unsplash.com') + utm
  };
}

// Công khai (trang đăng nhập chưa có token); chỉ trả ảnh nền, không có dữ liệu hệ thống.
router.get('/', async (req, res) => {
  const key = String(process.env.UNSPLASH_ACCESS_KEY || '').trim();
  if (!key) {
    return res.json({ success: false });
  }
  if (unsplashDisabled || Date.now() < retryAt) {
    return res.json({ success: false });
  }
  const { slot, remainingSec } = getSlotInfo();
  try {
    if (cache.slot !== slot || !cache.data) {
      cache = { slot, data: await fetchFromUnsplash(key, slot) };
    }
    res.set('Cache-Control', `public, max-age=${remainingSec}`);
    res.json({ success: true, slot, ...cache.data });
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      unsplashDisabled = true;
      console.warn('Unsplash chưa được cấu hình hợp lệ; chuyển sang ảnh đăng nhập cục bộ.');
    } else {
      retryAt = Date.now() + RETRY_DELAY_MS;
      console.warn('Không thể tải ảnh Unsplash; tạm dùng ảnh đăng nhập cục bộ.');
    }
    if (cache.data) return res.json({ success: true, ...cache.data });
    res.json({ success: false });
  }
});

router.getSlotInfo = getSlotInfo;
router.DESTINATIONS = DESTINATIONS;
router.DIA_DIEM_GIOI_THIEU = DIA_DIEM_GIOI_THIEU;
router.chuanHoaVanBan = chuanHoaVanBan;
router.timDiaDiemTheoAnh = timDiaDiemTheoAnh;
router.taoNoiDungTheoDiaDiem = taoNoiDungTheoDiaDiem;
router.locUngVienTheoDiaDiem = locUngVienTheoDiaDiem;

module.exports = router;
