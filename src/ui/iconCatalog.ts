// Icons for budgets and categories: emoji grouped by theme, each with a name and search words (English and
// Indonesian), so "makan", "bensin" or "listrik" find the right one as quickly as "food", "fuel" or "electricity".
export interface IconEntry { icon: string; name: string; words: string }
export interface IconGroup { key: string; label: string; icons: IconEntry[] }

const g = (key: string, label: string, rows: string[]): IconGroup => ({
  key, label, icons: rows.map((r) => { const [icon, name, words = ''] = r.split('|'); return { icon, name, words } }),
})

export const ICON_GROUPS: IconGroup[] = [
  g('food', 'Food and drink', [
    '🛒|Groceries|belanja dapur supermarket pasar market shopping cart', '🍜|Noodles|makan mie bakmi ramen meal food',
    '🍚|Rice|nasi makan beras meal food', '🍛|Curry|nasi kari rendang makan siang lunch', '🍔|Burger|fast food makan junk',
    '🍕|Pizza|takeaway makan', '🍗|Chicken|ayam goreng makan', '🍣|Sushi|japanese jepang makan',
    '🥗|Salad|healthy sehat diet sayur', '🍳|Cooking|masak breakfast sarapan egg telur', '🥘|Home cooking|masak lauk dapur',
    '🍱|Lunch box|bekal makan siang bento', '🍞|Bread|roti bakery breakfast', '🥐|Pastry|roti bakery croissant',
    '🍰|Cake|kue dessert sweets', '🍩|Doughnut|donat snack jajan', '🍪|Snacks|cemilan camilan jajan biscuit',
    '🍿|Popcorn|snack movie', '🍎|Fruit|buah apple', '🍌|Banana|pisang buah', '🥦|Vegetables|sayur sayuran',
    '🥩|Meat|daging butcher', '🐟|Fish|ikan seafood', '🥚|Eggs|telur', '🥛|Milk|susu dairy',
    '☕|Coffee|kopi cafe ngopi', '🧋|Bubble tea|boba teh es minuman', '🍵|Tea|teh minuman', '🥤|Soft drink|minuman soda es',
    '🍺|Beer|bir drinks bar', '🍷|Wine|anggur drinks', '🍽️|Dining out|makan di luar restoran restaurant eating out',
    '🛵|Food delivery|gofood grabfood pesan antar ojol delivery', '🧂|Spices|bumbu dapur kitchen', '💧|Water|air galon minum',
  ]),
  g('home', 'Home and bills', [
    '🏠|Home|rumah house household rumah tangga', '🏡|House|rumah kpr mortgage cicilan rumah', '🏢|Apartment|apartemen sewa rent kos kost',
    '🔑|Rent|sewa kontrakan kos kost', '💡|Electricity|listrik pln token bills tagihan', '🚿|Water bill|air pdam tagihan',
    '🔥|Gas|gas lpg elpiji kompor', '📶|Internet|wifi indihome internet tagihan', '📺|TV|televisi streaming cable',
    '📞|Phone bill|pulsa paket data telepon', '🧾|Bills|tagihan invoice receipt', '🧹|Cleaning|bersih bersih sapu laundry',
    '🧺|Laundry|cuci baju laundry', '🧴|Toiletries|sabun shampoo mandi', '🧻|Household supplies|tisu rumah tangga',
    '🛋️|Furniture|mebel sofa perabot', '🛏️|Bedroom|kasur tidur', '🪴|Plants|tanaman garden kebun', '🔧|Repairs|perbaikan servis tukang',
    '🛠️|Maintenance|perawatan renovasi', '🔌|Appliances|elektronik peralatan', '🗑️|Trash|sampah iuran', '🏘️|Neighbourhood|iuran rt rw ipl keamanan',
    '🧑‍🍳|Helper|art asisten rumah tangga pembantu', '🛡️|Insurance|asuransi', '🔒|Security|keamanan satpam',
  ]),
  g('transport', 'Transport', [
    '🚗|Car|mobil kendaraan', '⛽|Fuel|bensin bbm pertamina pertalite', '🏍️|Motorbike|motor sepeda motor', '🛵|Scooter|motor ojol',
    '🚕|Taxi|taksi gocar grabcar ride', '🚌|Bus|bis transjakarta busway', '🚆|Train|kereta krl mrt lrt commuter', '🚇|Metro|mrt subway',
    '✈️|Flights|pesawat tiket terbang flight', '🚢|Ferry|kapal laut', '🚲|Bicycle|sepeda bike', '🅿️|Parking|parkir',
    '🛣️|Tolls|tol e-toll', '🧰|Car service|servis bengkel oli', '🚙|Car loan|cicilan mobil leasing', '🪪|Licence|sim stnk pajak kendaraan',
  ]),
  g('shopping', 'Shopping', [
    '🛍️|Shopping|belanja mall shopee tokopedia', '👕|Clothes|baju pakaian fashion', '👗|Dress|baju fashion', '👟|Shoes|sepatu sneakers',
    '👜|Bags|tas', '💄|Beauty|makeup kosmetik skincare', '🧴|Skincare|perawatan kulit', '💇|Haircut|potong rambut salon barber',
    '💍|Jewellery|perhiasan emas', '⌚|Watch|jam tangan', '🕶️|Accessories|aksesoris kacamata', '📦|Online orders|paket online belanja online',
  ]),
  g('health', 'Health and fitness', [
    '💊|Medicine|obat apotek pharmacy', '🏥|Hospital|rumah sakit dokter', '🩺|Doctor|dokter klinik check up', '🦷|Dentist|dokter gigi',
    '👓|Glasses|kacamata optik', '🧘|Wellbeing|yoga meditasi', '🏋️|Gym|fitness olahraga', '🏃|Running|lari olahraga sport',
    '⚽|Football|futsal bola sport', '🏸|Badminton|bulu tangkis', '🏊|Swimming|renang', '🧠|Mental health|psikolog therapy',
    '❤️|Health|kesehatan bpjs', '💆|Massage|pijat spa',
  ]),
  g('family', 'Family and pets', [
    '👶|Baby|bayi anak popok diapers', '🍼|Baby supplies|susu formula bayi', '🧒|Kids|anak anak', '🎒|School|sekolah spp uang sekolah',
    '👨‍👩‍👧|Family|keluarga', '👵|Parents|orang tua ortu kiriman', '💑|Partner|pasangan date', '💒|Wedding|nikah pernikahan',
    '🐾|Pets|hewan peliharaan', '🐶|Dog|anjing', '🐱|Cat|kucing', '🐠|Fish tank|ikan hias akuarium', '🧸|Toys|mainan',
  ]),
  g('fun', 'Fun and travel', [
    '🎉|Celebrations|pesta party', '🎬|Movies|film bioskop cinema', '🎮|Games|game gaming top up', '🎵|Music|musik spotify concert konser',
    '🎧|Streaming|netflix spotify langganan subscription', '📚|Books|buku', '🎨|Hobbies|hobi seni art', '📷|Photography|kamera foto',
    '🏖️|Holiday|liburan pantai vacation', '🏕️|Camping|kemah outdoor', '🏨|Hotel|penginapan staycation', '🗺️|Travel|jalan jalan wisata trip',
    '🎟️|Tickets|tiket event', '🎤|Karaoke|nyanyi', '🎳|Bowling|hiburan', '🧩|Puzzles|board game',
  ]),
  g('work', 'Work and education', [
    '💼|Work|kerja kantor office', '💻|Laptop|komputer', '📱|Phone|hp handphone gadget', '🎓|Education|kuliah kursus pendidikan',
    '📖|Courses|kursus les belajar', '✏️|Stationery|alat tulis', '🖨️|Printing|print fotokopi', '🧑‍💻|Freelance|side job sampingan',
    '📈|Business|usaha bisnis', '🏪|Shop|toko warung', '🧑‍🏫|Tutoring|les privat guru',
  ]),
  g('money', 'Money and saving', [
    '💰|Savings|tabungan nabung', '🐷|Piggy bank|celengan tabungan', '🏦|Bank|bank transfer admin', '💳|Credit card|kartu kredit cicilan paylater',
    '💵|Cash|uang tunai', '🪙|Coins|koin receh', '📊|Investing|investasi saham reksadana', '🪙|Gold|emas logam mulia antam',
    '🏧|ATM|tarik tunai', '🧮|Tax|pajak', '📉|Debt|hutang pinjaman loan', '🆘|Emergency fund|dana darurat', '🎯|Goals|target impian',
    '🤲|Charity|sedekah donasi zakat amal infaq', '🕌|Zakat|zakat infaq', '⛪|Church|gereja persembahan perpuluhan', '🛕|Temple|pura vihara',
    '💸|Spending money|jajan uang saku pocket money', '🧧|Gifts of money|angpao thr', '📅|Subscriptions|langganan bulanan',
  ]),
  g('gifts', 'Gifts and events', [
    '🎁|Gifts|hadiah kado', '🎂|Birthday|ulang tahun ultah', '🌹|Flowers|bunga', '🎄|Christmas|natal', '🌙|Ramadan|puasa lebaran idul fitri mudik',
    '🧨|Lunar new year|imlek', '🎊|Events|acara', '💐|Condolences|duka', '✉️|Invitations|undangan kondangan',
  ]),
  g('other', 'Other', [
    '⭐|Favourite|favorit', '📌|Pinned|penting', '🌱|Growth|berkembang', '🔁|Recurring|rutin bulanan', '❓|Other|lain lain lainnya misc',
    '🧳|Luggage|koper', '🌍|World|dunia', '⚡|Quick|cepat', '🔔|Reminders|pengingat', '🗂️|Admin|administrasi dokumen',
  ]),
]

export const ALL_ICONS: IconEntry[] = ICON_GROUPS.flatMap((x) => x.icons)

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')

/** Icons whose name or words match every word typed (prefix match), exact names first, then the best name matches. */
export function searchIcons(query: string, limit = 60): IconEntry[] {
  const terms = norm(query).split(/\s+/).filter(Boolean)
  if (!terms.length) return []
  const seen = new Set<string>()
  const scored: { e: IconEntry; s: number }[] = []
  for (const e of ALL_ICONS) {
    const name = norm(e.name)
    const hay = `${name} ${norm(e.words)}`.split(/\s+/)
    if (!terms.every((t) => hay.some((w) => w.startsWith(t)))) continue
    if (seen.has(e.icon + e.name)) continue
    seen.add(e.icon + e.name)
    const s = terms.reduce((acc, t) => acc + (name.startsWith(t) ? 3 : name.split(/\s+/).some((w) => w.startsWith(t)) ? 2 : 1), name === terms.join(' ') ? 10 : 0)
    scored.push({ e, s })
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, limit).map((x) => x.e)
}

/** Common category words whose best icon a plain word search would miss or rank low. */
const PREFERRED: Record<string, string> = {
  food: '🍽️', makan: '🍽️', makanan: '🍽️', transport: '🚌', transportasi: '🚌', entertainment: '🎬', hiburan: '🎬',
  salary: '💼', gaji: '💼', income: '💵', pemasukan: '💵', bonus: '🎉', gift: '🎁', hadiah: '🎁', kado: '🎁', refund: '↩️', transfer: '🏦', health: '💊', kesehatan: '💊',
  fun: '🎉', hobby: '🎨', donation: '🤲', loan: '📉', pajak: '🧮', ojek: '🛵',
}

/** A few icons that suit a budget or category name ("Groceries" -> 🛒, "Bensin" -> ⛽). */
export function suggestIcons(name: string, limit = 6): IconEntry[] {
  const words = norm(name).split(/[^a-z0-9]+/).filter((w) => w.length >= 3)
  const out: IconEntry[] = []
  for (const w of words) {
    const p = PREFERRED[w]
    if (p && !out.some((o) => o.icon === p)) out.push(ALL_ICONS.find((e) => e.icon === p) ?? { icon: p, name: w, words: '' })
  }
  for (const w of words) for (const e of searchIcons(w, limit)) if (!out.some((o) => o.icon === e.icon)) out.push(e)
  return out.slice(0, limit)
}

/** The catalogue's name for an icon, for labels. */
export const iconName = (icon: string) => ALL_ICONS.find((e) => e.icon === icon)?.name ?? 'Icon'

/** A category's icon: the one picked, else the one that best suits its name (null when nothing fits). */
export const categoryIcon = (c: { icon: string | null; name: string }) => c.icon ?? suggestIcons(c.name, 1)[0]?.icon ?? null
