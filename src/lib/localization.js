import { useEffect, useMemo, useState } from 'react'
import {
  getLocaleSettings,
  saveLocaleSettings,
  subscribeToSettingsChanges,
} from './localSettings'

const messages = {
  en: {
    'nav.home': 'Home',
    'nav.classes': 'Classes',
    'nav.library': 'Library',
    'nav.materials': 'Materials',
    'nav.settings': 'Settings',
    'nav.tasks': 'Tasks',
    'nav.downloads': 'Downloads',
    'utility.search': 'Search',
    'utility.notifications': 'Notifications',
    'role.account': 'Kakshya account',
    'role.teacher': 'Teacher',
    'role.student': 'Student',
    'settings.title': 'Settings',
    'settings.subtitle': 'Account, live class defaults and language preferences.',
    'settings.profile': 'Profile & Account',
    'settings.preferences': 'Preferences',
    'settings.language': 'Language & Locale',
    'settings.saveChanges': 'Save changes',
    'settings.savePreferences': 'Save preferences',
    'settings.applyLanguage': 'Apply language',
    'preflight.title': "Prepare lesson",
    'preflight.location': "In-person classroom",
    'preflight.past': "Past lessons",
    'preflight.materials': "Teaching materials",
    'preflight.manage': "Manage materials",
    'preflight.retry': "Retry class materials",
    'preflight.noSelection': "No materials selected — start directly on a whiteboard.",
    'preflight.noMaterials': "No materials attached",
    'preflight.blankHint': "Start with a blank whiteboard or add a resource.",
    'preflight.order': "Teaching material order",
    'preflight.orderAria': "Selected material teaching order",
    'preflight.orderHelp': "Materials open in this order. Adjust only if you want to change it.",
    'preflight.orderInstruction': "Open Teaching material order to rearrange your lesson.",
    'preflight.orderPrefix': "Teaching order:",
    'preflight.startWith': "Start with:",
    'preflight.selectedInfo': "{count} selected · PDF, slides, images and whiteboard",
    'preflight.orderSelected': "{count} selected · Open to rearrange",
    'preflight.moveEarlier': "Move {name} earlier",
    'preflight.moveLater': "Move {name} later",
    'preflight.checkingBefore': "Checking class materials before teaching.",
    'preflight.verifying': "Checking materials against your class access…",
    'preflight.unavailable': "Class materials unavailable. Retry or manage the class above.",
    'preflight.unconfirmed': "Your previous material choices are not confirmed.",
    'preflight.blockedState': "This class is {status}; teaching cannot start until it is active.",
    'preflight.memoryExcluded': "Not saved to Class Memory",
    'preflight.memorySave': "Class Memory will save",
    'preflight.setup': "Check your setup",
    'preflight.ready': "Teaching desk ready",
    'preflight.materialCount': "{count} materials",
    'preflight.materialCountOne': "{count} material",
    'preflight.excludedCount': "{count} selected materials won’t be saved to Class Memory",
    'preflight.excludedOne': "{count} selected material won’t be saved to Class Memory",
    'preflight.start': "Start teaching",
    'preflight.opening': "Opening teaching desk…",
    'preflight.modeUnavailable': "Online and Hybrid teaching are coming soon",
    'preflight.connectOnline': "Connect the online classroom",
    'preflight.classBlocked': "This class is paused or archived; teaching cannot start.",
    'preflight.verifyFirst': "Confirm class materials before starting. Retry the fetch below.",
    'preflight.micMuted': "Microphone is muted (you can unmute during session)",
    'preflight.reusing': "Teaching again from Class Memory",
    'preflight.reuseDetail': "{available} of {requested} materials available · New lesson, clean annotations",
    'preflight.reuseUnavailable': "{count} former materials are no longer available in this class.",
    'preflight.previous': "Previously taught:",
    'preflight.usedLast': "Used in your last class",
    'preflight.readyForClass': "Ready for class",
    'preflight.errorVerify': "Could not verify available class resources.",
    'preflight.errorStart': "Kakshya could not start this teaching session.",
    'preflight.errorConnection': "Teaching could not start. Check your connection and try again.",
  },
  ne: {
    'nav.home': 'गृहपृष्ठ',
    'nav.classes': 'कक्षाहरू',
    'nav.library': 'सामग्री',
    'nav.materials': 'सामग्री',
    'nav.settings': 'सेटिङ्स',
    'nav.tasks': 'कार्यहरू',
    'nav.downloads': 'डाउनलोड',
    'utility.search': 'खोज्नुहोस्',
    'utility.notifications': 'सूचनाहरू',
    'role.account': 'Kakshya खाता',
    'role.teacher': 'शिक्षक',
    'role.student': 'विद्यार्थी',
    'settings.title': 'सेटिङ्स',
    'settings.subtitle': 'खाता, प्रत्यक्ष कक्षाका पूर्वनिर्धारित विकल्प र भाषा प्राथमिकता।',
    'settings.profile': 'प्रोफाइल र खाता',
    'settings.preferences': 'प्राथमिकताहरू',
    'settings.language': 'भाषा र क्षेत्रीय ढाँचा',
    'settings.saveChanges': 'परिवर्तन सुरक्षित गर्नुहोस्',
    'settings.savePreferences': 'प्राथमिकता सुरक्षित गर्नुहोस्',
    'settings.applyLanguage': 'भाषा लागू गर्नुहोस्',
    'preflight.title': "पाठको तयारी",
    'preflight.location': "प्रत्यक्ष कक्षाकोठा",
    'preflight.past': "अघिल्ला पाठहरू",
    'preflight.materials': "शिक्षण सामग्री",
    'preflight.manage': "सामग्री व्यवस्थापन",
    'preflight.retry': "कक्षाका सामग्री फेरि जाँच्नुहोस्",
    'preflight.noSelection': "कुनै सामग्री छानिएको छैन — ह्वाइटबोर्डबाट सिधै सुरु गर्नुहोस्।",
    'preflight.noMaterials': "कुनै सामग्री संलग्न छैन",
    'preflight.blankHint': "खाली ह्वाइटबोर्डबाट सुरु गर्नुहोस् वा सामग्री थप्नुहोस्।",
    'preflight.order': "पढाउने सामग्रीको क्रम",
    'preflight.orderAria': "छानिएका शिक्षण सामग्रीहरूको क्रम",
    'preflight.orderHelp': "सामग्री यही क्रममा खुल्छन्। आवश्यक भए मात्र क्रम बदल्नुहोस्।",
    'preflight.orderInstruction': "पाठको क्रम बदल्न पढाउने सामग्रीको क्रम खोल्नुहोस्।",
    'preflight.orderPrefix': "पढाउने क्रम:",
    'preflight.startWith': "यसबाट सुरु गर्नुहोस्:",
    'preflight.selectedInfo': "{count} छानिएका · PDF, स्लाइड, चित्र र ह्वाइटबोर्ड",
    'preflight.orderSelected': "{count} छानिएका · क्रम बदल्न खोल्नुहोस्",
    'preflight.moveEarlier': "{name} लाई अगाडि सार्नुहोस्",
    'preflight.moveLater': "{name} लाई पछाडि सार्नुहोस्",
    'preflight.checkingBefore': "पढाउनुअघि कक्षा सामग्री जाँच्दैछ…",
    'preflight.verifying': "तपाईंको कक्षा पहुँचअनुसार सामग्री जाँच्दैछ…",
    'preflight.unavailable': "कक्षा सामग्री उपलब्ध छैनन्। फेरि प्रयास गर्नुहोस् वा माथिबाट व्यवस्थापन गर्नुहोस्।",
    'preflight.unconfirmed': "पहिले छानिएका सामग्रीहरू पुष्टि भएका छैनन्।",
    'preflight.blockedState': "यो कक्षा {status} अवस्थामा छ; सक्रिय नभएसम्म पढाउन मिल्दैन।",
    'preflight.memoryExcluded': "कक्षा स्मृतिमा सुरक्षित हुँदैन",
    'preflight.memorySave': "कक्षा स्मृति सुरक्षित हुनेछ",
    'preflight.setup': "सेटअप जाँच्नुहोस्",
    'preflight.ready': "शिक्षण कार्यक्षेत्र तयार छ",
    'preflight.materialCount': "{count} सामग्री",
    'preflight.materialCountOne': "{count} सामग्री",
    'preflight.excludedCount': "छानिएका {count} सामग्री कक्षा स्मृतिमा सुरक्षित हुँदैनन्",
    'preflight.excludedOne': "छानिएको {count} सामग्री कक्षा स्मृतिमा सुरक्षित हुँदैन",
    'preflight.start': "पढाउन सुरु गर्नुहोस्",
    'preflight.opening': "शिक्षण कार्यक्षेत्र खोल्दैछ…",
    'preflight.modeUnavailable': "अनलाइन र हाइब्रिड शिक्षण चाँडै आउँदैछ",
    'preflight.connectOnline': "अनलाइन कक्षामा जडान गर्नुहोस्",
    'preflight.classBlocked': "यो कक्षा रोकिएको वा अभिलेखमा राखिएको छ; पढाउन मिल्दैन।",
    'preflight.verifyFirst': "सुरु गर्नुअघि कक्षा सामग्री पुष्टि गर्नुहोस्। तलबाट फेरि जाँच्नुहोस्।",
    'preflight.micMuted': "माइक्रोफोन बन्द छ (कक्षा चल्दा खोल्न सक्नुहुन्छ)",
    'preflight.reusing': "कक्षा स्मृतिबाट फेरि पढाउँदै",
    'preflight.reuseDetail': "{requested} मध्ये {available} सामग्री उपलब्ध · नयाँ पाठ, नयाँ टिप्पणी",
    'preflight.reuseUnavailable': "पहिले प्रयोग भएका {count} सामग्री अब यस कक्षामा उपलब्ध छैनन्।",
    'preflight.previous': "पहिले पढाइएको:",
    'preflight.usedLast': "पछिल्लो कक्षामा प्रयोग भएको",
    'preflight.readyForClass': "कक्षाका लागि तयार",
    'preflight.errorVerify': "कक्षा सामग्री पुष्टि गर्न सकिएन।",
    'preflight.errorStart': "Kakshya ले शिक्षण सत्र सुरु गर्न सकेन।",
    'preflight.errorConnection': "पढाउन सुरु हुन सकेन। जडान जाँचेर फेरि प्रयास गर्नुहोस्।",
  },
}

export function translate(language, key, params = {}) {
  const fallback = messages.en[key] || ''
  const template = messages[language]?.[key] || fallback

  return Object.entries(params).reduce(
    (value, [name, replacement]) => value.replaceAll('{' + name + '}', String(replacement)),
    template,
  )
}

export function formatAppDateLabel(dateLabel, localeSettings) {
  const parsed = new Date(dateLabel)
  if (Number.isNaN(parsed.getTime())) return dateLabel

  const language = localeSettings.language === 'ne' ? 'ne-NP' : 'en-NP'
  const numberingSystem = localeSettings.numerals === 'deva' ? 'deva' : 'latn'
  const locale = language + '-u-nu-' + numberingSystem

  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(parsed)
}

export function formatLocalePreview(localeSettings) {
  const language = localeSettings.language === 'ne' ? 'ne-NP' : 'en-NP'
  const numberingSystem = localeSettings.numerals === 'deva' ? 'deva' : 'latn'
  const locale = language + '-u-nu-' + numberingSystem
  const sample = new Date('2026-10-04T18:00:00')

  const date = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(sample)

  const time = new Intl.DateTimeFormat(locale, {
    hour: 'numeric',
    minute: '2-digit',
    hour12: localeSettings.timeFormat !== '24',
  }).format(sample)

  const students = new Intl.NumberFormat(locale).format(28)

  return { date, time, students }
}

export function useLocale(role = 'account') {
  const [localeSettings, setLocaleState] = useState(() => getLocaleSettings(role))

  useEffect(() => {
    setLocaleState(getLocaleSettings(role))
    return subscribeToSettingsChanges((event) => {
      if (!event.detail?.role || event.detail.role === role) {
        setLocaleState(getLocaleSettings(role))
      }
    })
  }, [role])

  const t = useMemo(
    () => (key, params) => translate(localeSettings.language, key, params),
    [localeSettings.language],
  )

  function setLanguage(language) {
    saveLocaleSettings(role, { language })
  }

  return {
    language: localeSettings.language,
    localeSettings,
    setLanguage,
    t,
  }
}
