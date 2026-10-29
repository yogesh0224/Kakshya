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
    'settings.languageHelp': 'Choose a language for supported interface labels and how times and numerals appear. Most classroom and teaching screens still use English. These preferences are saved only in this browser for this account.',
    'settings.languageChoice': 'Interface language',
    'settings.englishDetail': 'English interface',
    'settings.nepaliDetail': 'Partial Nepali translation',
    'settings.translationNotice': 'Nepali translation is not yet complete. Classroom workflows, teaching tools and many error messages still appear in English.',
    'settings.timeFormat': 'Time format',
    'settings.hour12': '12-hour',
    'settings.hour24': '24-hour',
    'settings.numerals': 'Numerals',
    'settings.latin': 'Latin',
    'settings.devanagari': 'Devanagari',
    'settings.preview': 'Preview',
    'settings.date': 'Date',
    'settings.classTime': 'Class time',
    'settings.students': 'Students',
    'settings.localeNote': 'Name, email, phone and institution sync through your Kakshya account. Language and display preferences stay in this browser. Class codes and verification codes remain in Latin characters for clarity.',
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
    'settings.languageHelp': 'समर्थित इन्टरफेसका शब्दहरूका लागि भाषा र समय तथा अङ्क देखाउने ढाँचा छान्नुहोस्। धेरै कक्षा र शिक्षण पृष्ठहरू अझै अंग्रेजीमै छन्। यी प्राथमिकताहरू यस खाताका लागि यही ब्राउजरमा मात्र सुरक्षित हुन्छन्।',
    'settings.languageChoice': 'इन्टरफेसको भाषा',
    'settings.englishDetail': 'अंग्रेजी इन्टरफेस',
    'settings.nepaliDetail': 'आंशिक नेपाली अनुवाद',
    'settings.translationNotice': 'नेपाली अनुवाद अझै पूरा भएको छैन। कक्षाका प्रक्रियाहरू, शिक्षण उपकरण र धेरै त्रुटि सन्देशहरू अंग्रेजीमै देखिन्छन्।',
    'settings.timeFormat': 'समयको ढाँचा',
    'settings.hour12': '१२-घण्टे',
    'settings.hour24': '२४-घण्टे',
    'settings.numerals': 'अङ्कहरू',
    'settings.latin': 'ल्याटिन',
    'settings.devanagari': 'देवनागरी',
    'settings.preview': 'पूर्वावलोकन',
    'settings.date': 'मिति',
    'settings.classTime': 'कक्षाको समय',
    'settings.students': 'विद्यार्थीहरू',
    'settings.localeNote': 'नाम, इमेल, फोन र संस्थाको विवरण Kakshya खातासँग सिंक हुन्छ। भाषा र प्रदर्शन प्राथमिकताहरू यही ब्राउजरमा रहन्छन्। कक्षा कोड र प्रमाणीकरण कोड स्पष्टताका लागि ल्याटिन अक्षरमा रहन्छन्।',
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
