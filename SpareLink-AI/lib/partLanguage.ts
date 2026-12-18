const partNames: Record<string, { hindi: string; marathi: string }> = {
  "Ball Bearing": { hindi: "बॉल बेयरिंग", marathi: "बॉल बेअरिंग" },
  "Proximity Sensor": { hindi: "निकटता सेंसर", marathi: "समीपता सेन्सर" },
  "Conveyor Belt": { hindi: "कन्वेयर बेल्ट", marathi: "कन्वेयर बेल्ट" },
  "Hydraulic Valve": { hindi: "हाइड्रॉलिक वाल्व", marathi: "हायड्रॉलिक व्हॉल्व्ह" },
  "AC Motor": { hindi: "एसी मोटर", marathi: "एसी मोटर" },
  "Spur Gear": { hindi: "स्पर गियर", marathi: "स्पर गिअर" },
  "Water Pump": { hindi: "पानी का पंप", marathi: "पाण्याचा पंप" },
  "Power Relay": { hindi: "पावर रिले", marathi: "पॉवर रिले" },
  "Pneumatic Cylinder": { hindi: "वायवीय सिलेंडर", marathi: "वायवीय सिलिंडर" },
  "Oil Seal": { hindi: "तेल सील", marathi: "तेल सील" },
  "Limit Switch": { hindi: "लिमिट स्विच", marathi: "मर्यादा स्विच" },
};

const spareWords: Record<string, { hindi: string; marathi: string }> = {
  bearing: { hindi: "बेयरिंग", marathi: "बेअरिंग" }, sensor: { hindi: "सेंसर", marathi: "सेन्सर" },
  conveyor: { hindi: "कन्वेयर", marathi: "कन्वेयर" }, belt: { hindi: "बेल्ट", marathi: "बेल्ट" },
  hydraulic: { hindi: "हाइड्रॉलिक", marathi: "हायड्रॉलिक" }, valve: { hindi: "वाल्व", marathi: "व्हॉल्व्ह" },
  motor: { hindi: "मोटर", marathi: "मोटर" }, gear: { hindi: "गियर", marathi: "गिअर" },
  pump: { hindi: "पंप", marathi: "पंप" }, relay: { hindi: "रिले", marathi: "रिले" },
  cylinder: { hindi: "सिलेंडर", marathi: "सिलिंडर" }, seal: { hindi: "सील", marathi: "सील" },
  switch: { hindi: "स्विच", marathi: "स्विच" },
};

export function localPartName(name: string, lang = "English") {
  if (lang === "English") return name;
  const language = lang === "हिन्दी" ? "hindi" : "marathi";
  if (partNames[name]) return partNames[name][language];
  return name.split(/(\s+)/).map((word) => spareWords[word.toLowerCase()]?.[language] || word).join("");
}

export function canonicalPartQuery(query = "") {
  let normalized = query.toLowerCase();
  Object.entries(partNames).forEach(([english, translations]) => {
    Object.values(translations).forEach((translated) => {
      normalized = normalized.replaceAll(translated.toLowerCase(), english.toLowerCase());
    });
  });
  Object.entries(spareWords).forEach(([english, translations]) => {
    Object.values(translations).forEach((translated) => {
      normalized = normalized.replaceAll(translated.toLowerCase(), english);
    });
  });
  return normalized;
}
