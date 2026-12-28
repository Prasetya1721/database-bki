import {
  CertTrackDatabase,
  MasterCatalog,
  MasterCompetencyItem,
  MasterDocumentCodeItem,
  MasterInspectorItem,
  MasterMarketItem,
  MasterProductItem,
} from "./types";

const RAW_DOCUMENT_CODES: Array<{
  code: string;
  name: string;
  category: string;
}> = [
  {
    code: "01",
    name: "Berita Acara Layanan Jasa",
    category: "Berita Acara",
  },
  {
    code: "02-03",
    name: "Laporan dan Sertifikat Hasil Layanan Jasa",
    category: "Laporan & Sertifikat",
  },
  {
    code: "03",
    name: "Laporan Hasil Layanan Jasa",
    category: "Laporan",
  },
];

const RAW_COMPETENCY_CODES: Array<{ code: string; name: string }> = [
  { code: "L01", name: "Pemetaan" },
  { code: "L02", name: "Survey/Identifikasi/Inventarisasi" },
  { code: "L03", name: "Inspeksi" },
  { code: "L04", name: "Assessment" },
  { code: "L05", name: "Audit" },
  { code: "L06", name: "Pengujian" },
  { code: "L07", name: "Pengujian Laboratorium" },
  { code: "L08", name: "Monitoring" },
  { code: "L09", name: "Supervisi" },
  { code: "L10", name: "Konsultansi" },
  { code: "L11", name: "Sertifikasi" },
  { code: "L12", name: "Training" },
  { code: "L13", name: "Labor Survey" },
];

const RAW_MARKET_CODES: Array<{ code: string; name: string }> = [
  { code: "P1", name: "Migas" },
  { code: "P2", name: "Minerba" },
  { code: "P3", name: "EBTKE" },
  { code: "P4", name: "Kelistrikan" },
  { code: "P5", name: "Nakertrans" },
  { code: "P6", name: "Dephub" },
  { code: "P7", name: "Perindustrian" },
  { code: "P8", name: "BKI" },
  { code: "P9", name: "Lain-lain" },
];

const RAW_PRODUCTS: Array<{ code: string; name: string }> = [
  { code: "E01", name: "Refinery/ Industrial Instalation Fitness Inspection, Supervision & Certification" },
  { code: "E02", name: "Platform Design & Analysis, Inspection, Supervision & Certification" },
  { code: "E03", name: "Pressure Vessel Design & Analysis Inspection, Supervision & Certification" },
  { code: "E04", name: "Crane Design & Analysis, Inspection, Supervision & Certification" },
  { code: "E05", name: "Pipe Line Design & Analysis Inspection, Supervision & Certification" },
  { code: "E06", name: "Rotating Equipment (Pump, Compressor, etc) Inspection, Supervision & Certification" },
  { code: "E07", name: "Electrical Equipment Inspection, Supervision & Certification" },
  { code: "E08", name: "StorageTank Design & Analysis Inspection, Supervision & Certification" },
  { code: "E09", name: "RIG Design & Analysis, Inspection, Supervision & Certification" },
  { code: "E10", name: "Pressure Safety Valve Design & Analysis, Inspection, Testing & Certification" },
  { code: "E11", name: "Metering System Inspection, Supervision & Certification" },
  { code: "E12", name: "Safety Devices / Equipment / System / Instalation Inspection, Supervision & Certification" },
  { code: "E13", name: "Risk Based Inspection (RBI) Consultant & Audit" },
  { code: "E14", name: "Power Plan Installation, Inspection & Certification (SLO DJK)" },
  { code: "E15", name: "Installation of High Voltage Consumer Electricity Utilization, Inspection & Certification (SLO DJK)" },
  { code: "E16", name: "Installation of Medium Voltage Consumer Electricity Utilization, Inspection & Certification (SLO DJK)" },
  { code: "E17", name: "Rigging/Lifting Gear Design, Inspection, Testing & Certification" },
  { code: "E18", name: "Well Head & Drilling Unit (BOP, Tubing Casing, X-Over, etc) Inspection, Testing & Certification" },
  { code: "E19", name: "Valve Inspection, Testing & Certification" },
  { code: "E20", name: "Cementing Unit Inspection, Testing & Certification" },
  { code: "E21", name: "Boiler Design & Analysis, Inspection, Supervision & Certification" },
  { code: "E22", name: "Management System HSE / SMK3 Audit & Certification" },
  { code: "E23", name: "Heliport Design & Analysis, Inspection & Certification" },
  { code: "E24", name: "Rail Design & Analysis, Testing, Inspection, & Certification." },
  { code: "E25", name: "Rigging/Lifting Gear Design, Inspection, Testing & Certification" },
  { code: "E26", name: "Lightning Arrestor Design, Inspection, Testing & Certification" },
  { code: "E27", name: "Fire & Flame Arrester System Inspection, Testing & Certification" },
  { code: "E28", name: "Welder Qualification & Certification" },
  { code: "E29", name: "Welding Procedure Specification Consultant, Qualification & Certification" },
  { code: "E30", name: "Remaining Life Assessment (RLA) of Refinery & Structural Equipment" },
  { code: "E31", name: "Corrosion Protection (Coating/Painting, CP, Etc) Design, Inspection, Testing & Analysis" },
  { code: "E32", name: "HAZOP/HAZID Audit, Verification & Consultant" },
  { code: "E33", name: "Top Side Facilities Independent Verification" },
  { code: "E34", name: "Oil & Gas Asset Integrity" },
  { code: "E35", name: "Oil & Gas Equipment Feasibility Study" },
  { code: "E36", name: "Oil & Gas Structural (Local & Global) Analysis" },
  { code: "E37", name: "Oil & Gas FEED" },
  { code: "E38", name: "Various Non Destructive Test/Examination (NDT/E)" },
  { code: "E39", name: "Material Mechanical & Chemical Destructive Test (DT)" },
  { code: "E40", name: "Underwater Survey" },
  { code: "E41", name: "Wire Rope Test" },
  { code: "E42", name: "Casing-Tubing Inspection, Testing & Certification" },
  { code: "E43", name: "Box Crossover Thread Inspection, Testing & Certification" },
  { code: "E44", name: "Working at Height/Rope Access Techniq (RAT)" },
  { code: "E45", name: "Oil & Gas VSD Transport Skid Design, Inspection, Testing & Certification" },
  { code: "E46", name: "Oil & Gas Container Metal Box Design, Inspection, Testing & Certification" },
  { code: "E47", name: "Oil & Gas Basket Inspection Design, Inspection, Testing & Certification" },
  { code: "E48", name: "Oil & Gas Skid and Spreader Bar Inspection, Testing & Certification" },
  { code: "E49", name: "Transport Tank Inspection Design, Inspection, Testing & Certification" },
  { code: "E50", name: "Energy & Industrial Man Power Supply" },
  { code: "E51", name: "Survey Lifting Batu Bara (Minerba)" },
  { code: "E52", name: "Various Industrial & Social Mapping & Survey" },
  { code: "E53", name: "Survey Barang Modal Bukan Baru (KEMENDAG)" },
  { code: "E54", name: "Information Technology System & Infrastructure" },
  { code: "E55", name: "Civil & Industrial Infrastructure" },
];

const RAW_INSPECTOR_NAMES: string[] = [
  "R. AGUS DODDY D, ST",
  "R. SAPTO AGUNG P, ST",
  "YUDI PRAWOTO, ST",
  "AGUS SUNARTO, ST",
  "BAMBANG WIJANARKO",
  "JOKO UTOMO, ST",
  "MAMIN RIFFIA K, ST, MT.",
  "HARRYS PAHALA M, ST",
  "YUSRIADY B. RUGA, ST",
  "LILAH KURNIA SARI, ST",
  "HENDRA KESUMA ST",
  "FERNANDO S, ST",
  "BRAHMANTI P.S.P. ST",
  "M. YUFIAN RIDHANANDA, ST",
  "AZHAR GHIPARI, ST",
  "EDIT HASTA P, ST",
  "NOVELLA MUSYA, ST.",
  "RIZKI ALDILLA TAMTURA",
  "FERRY HARFIANTO, ST",
  "ARIF RACHMAN, A.md",
  "HADI SANTOSO",
  "SUSETYO W. BUDIARDHI",
  "CATUR WIBOWO, ST",
  "SUDIRO, A.md",
  "BUSROL KARIM, ST",
  "JOKO SUSILO, ST",
  "SYAFRIL",
  "RAHADI SIGIT W.",
  "DINO VITA LARASANTO",
  "SIGIT SUHAKSO",
  "FATKHURROHMAN",
  "MUHAMMAD ARIS SULTAN",
  "DANIEL MAHARDIKA",
  "WINARTO",
  "IRAWAN WIJAYANTO, ST",
  "MUGHNI COKROBASWORO, ST.",
  "MUHAMMAD RIZAL P, ST",
  "SULUNG FAJAR SAMUDRA, ST.",
  "YANUAR WIJAYANTO, ST.",
  "GALUH SURYA WIJAYANTO, A.Md.",
  "ARIF RAHMAN HAKIM, ST.",
  "KENEDI PANGARIBUAN, ST.",
  "DIMAS PUTRA PRASETYO, ST.",
  "SEPTHIAN DWI SAPUTRA, ST.",
  "DIAN MUHAMAD J. A.",
  "ERWIN SURYANTHO, ST",
  "ANANG YUNIAWAN, ST",
  "NOVA TURANTORO P.",
  "HENKY VIEDIAN SANTOSO",
  "MUSYAFAK ARIEF M.",
  "DIMAS ALIF YUNAS",
  "FIRMAN BUDIYANTO",
  "AFANI ROMA ARISA",
  "IQBAL REZKY",
  "EVAN EGA RIZKIARSA",
  "MURDIYANTA",
  "NOVALDER",
  "IRMA YUNIATI",
  "SAYYID FARID",
  "YUDI ARISANDI YS.",
  "DWI SUNARSO",
  "RANDI RANTE",
  "SISWANTO",
  "AL AKSHAR",
  "ERWIN",
  "JONAS TAHIYA",
  "HENGKY PRABOWO",
  "MUHAMMAD RIO",
  "NURCAHYO FEBRIANTO P.",
  "ALDI MUHAMMAD RIYANTO",
  "ALDI WAHYU PRASETYO",
  "MUHAMAD ARDIANSYAH",
  "ANDI NUR IFRAH AHMAD",
  "RUDI PURWANTO",
  "TATAG ABIYOSO UTOMO",
  "REVI RINALDI",
  "ANDRYAN HERWINSYAH",
  "ZACKY ARFATUL",
  "SUSANTO",
  "YULIANUS",
  "JAMAL",
  "AGUS SUPRIYADI",
  "RAYHAN RIFHANDANI",
  "LILIK PATONAH",
  "SUGIRI EKA BRATA",
  "SINTHA RIZKIA",
  "ANDIKA BAGAS RISMAWAN",
  "AZIB MUZANI",
  "ZIAUDDIN",
  "WAHYU PRIAMBODO",
  "ANDI NUR IFRAH",
  "GURUH WIJANARKO",
  "HARLEMBERT GULTOM",
  "EBBY WIBOWO",
  "NELWAN",
  "RADEN MAS FELDZA J A",
  "MUHAMAD FAJRI AULIA",
  "OKTA VIANI",
  "PRABOWO KUSUMA WINAHYU",
  "AGUNG SETIAWAN",
  "HARI PRASETYO",
  "RISKI ARBIANSYAH",
  "ANDRE RESDIANTO",
  "IBNU FANDY",
  "ZULKARNAIN",
  "AZHAR NUR FAKHRI",
  "NAVAL FATUR RAHMAN",
  "BIMO DWI",
  "BAGUS INDRAJAYA",
  "CHRISTOFUS MARCHIAVELLY",
  "SYAIMAIDZAR AGUNG PUTRA",
  "HENDY ZULFAN",
];

export function createDefaultMasterCatalog(): MasterCatalog {
  const now = new Date().toISOString();

  const document_codes: MasterDocumentCodeItem[] = RAW_DOCUMENT_CODES.map(
    (d, idx) => ({
      id: `doc-${String(idx + 1).padStart(2, "0")}`,
      code: d.code,
      name: d.name,
      category: d.category,
      is_active: true,
    })
  );

  const competency_codes: MasterCompetencyItem[] = RAW_COMPETENCY_CODES.map(
    (l) => ({
      id: `comp-${l.code.toLowerCase()}`,
      code: l.code,
      name: l.name,
      is_active: true,
    })
  );

  const market_codes: MasterMarketItem[] = RAW_MARKET_CODES.map((p) => ({
    id: `mkt-${p.code.toLowerCase()}`,
    code: p.code,
    name: p.name,
    is_active: true,
  }));

  const products: MasterProductItem[] = RAW_PRODUCTS.map((e) => ({
    id: `prod-${e.code.toLowerCase()}`,
    code: e.code,
    name: e.name,
    is_active: true,
  }));

  const seenNames = new Set<string>();
  const inspectors: MasterInspectorItem[] = [];
  for (const rawName of RAW_INSPECTOR_NAMES) {
    const clean = rawName.replace(/\s+/g, " ").trim();
    const key = clean.toUpperCase();
    if (!clean || seenNames.has(key)) continue;
    seenNames.add(key);
    inspectors.push({
      id: `insp-${String(inspectors.length + 1).padStart(3, "0")}`,
      name: clean,
      code: `INSP-${String(inspectors.length + 1).padStart(3, "0")}`,
      specialization: null,
      is_active: true,
    });
  }

  return {
    document_codes,
    competency_codes,
    market_codes,
    products,
    inspectors,
    updated_at: now,
  };
}

/**
 * Memastikan db.master_catalog selalu terisi (mengisi otomatis data bawaan
 * bila database lama belum memiliki entri master_catalog).
 */
export function ensureMasterCatalog(db: CertTrackDatabase): MasterCatalog {
  const defaults = createDefaultMasterCatalog();
  if (!db.master_catalog) {
    db.master_catalog = defaults;
    return db.master_catalog;
  }

  const mc = db.master_catalog;
  db.master_catalog = {
    document_codes: Array.isArray(mc.document_codes)
      ? mc.document_codes
      : defaults.document_codes,
    competency_codes: Array.isArray(mc.competency_codes)
      ? mc.competency_codes
      : defaults.competency_codes,
    market_codes: Array.isArray(mc.market_codes)
      ? mc.market_codes
      : defaults.market_codes,
    products: Array.isArray(mc.products) ? mc.products : defaults.products,
    inspectors: Array.isArray(mc.inspectors)
      ? mc.inspectors
      : defaults.inspectors,
    updated_at: mc.updated_at || defaults.updated_at,
  };
  return db.master_catalog;
}
