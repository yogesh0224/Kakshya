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
    'teaching.stepsHeading': "What happens next",
    'teaching.stepsIntro': "A short pilot onboarding.",
    'teaching.stepRequest': "Request",
    'teaching.stepRequestDetail': "Tell us what you teach.",
    'teaching.stepTry': "Try",
    'teaching.stepTryDetail': "Teach 2 live classes free.",
    'teaching.stepContinue': "Continue",
    'teaching.stepContinueDetail': "Choose a plan when the trial ends.",
    'teaching.learningStays': "Your learning classes stay available throughout onboarding.",
    'teaching.onboarding': "Teacher onboarding",
    'teaching.aboutTeaching': "Tell us about your teaching.",
    'teaching.twoAnswers': "Two required answers. We’ll handle the rest with you.",
    'teaching.context': "Teaching context *",
    'teaching.chooseOne': "Choose one",
    'teaching.school': "School / college",
    'teaching.coaching': "Tuition / coaching",
    'teaching.tutor': "Independent tutor",
    'teaching.peer': "Peer / study group",
    'teaching.other': "Other",
    'teaching.subject': "What do you teach? *",
    'teaching.subjectPlaceholder': "e.g. DBMS, Mathematics",
    'teaching.learners': "Typical learner count",
    'teaching.contact': "Phone / contact",
    'teaching.optional': "Optional",
    'teaching.sending': "Sending request…",
    'teaching.submit': "Send teaching request",
    'teaching.received': "Request received · In review",
    'teaching.coordinateTrial': "We’ll coordinate your teaching trial.",
    'teaching.requestedDescription': "Your account stays in learning mode until the Kakshya team activates teaching access. You can still use your enrolled learning classes while the request is reviewed.",
    'teaching.backClasses': "Back to classes",
    'teaching.home': "Home",
    'teaching.support': "Support",
    'teaching.declined': "Previous request not approved",
    'teaching.declinedDescription': "You can update your teaching details and submit a new request for review, or contact Kakshya support for help.",
    'teaching.trial': "Teaching trial",
    'teaching.trialActive': "Your free trial is active.",
    'teaching.trialComplete': "Your free live classes are complete.",
    'teaching.trialActiveDescription': "Use the trial with real learners and keep your learning classes alongside it.",
    'teaching.trialCompleteDescription': "Your learning access continues. Teaching resumes when a plan is activated.",
    'teaching.remainingOne': "{remaining} of {max} free live class left",
    'teaching.remainingMany': "{remaining} of {max} free live classes left",
    'teaching.createTrial': "Create trial class",
    'teaching.openTeaching': "Open teaching class",
    'teaching.myLibrary': "My Library",
    'teaching.active': "Teaching active",
    'teaching.readyToTeach': "You’re ready to teach.",
    'teaching.approvedDescription': "Create classes, prepare reusable resources, and run live sessions.",
    'teaching.createClass': "Create class",
    'teaching.viewTeaching': "View teaching classes",
    'teaching.paused': "Teaching is paused",
    'teaching.pausedDescription': "Teaching privileges are paused. Your learning classes and materials remain available; contact support for reactivation guidance.",
    'teaching.pageKicker': "Teaching",
    'teaching.pageTitle': "Teach on Kakshya.",
    'teaching.pageIntro': "Apply once, try two real live classes, then continue only if Kakshya fits your teaching.",
    'teaching.checkingPermissions': "Checking server permissions",
    'teaching.checkingEligibility': "Checking current teaching eligibility with Django…",
    'teaching.retryEligibility': "Retry eligibility check",
    'teaching.cachedNotAuthorization': "Previously cached teaching access does not authorize creating or starting classes.",
    'teaching.badgeReview': "Team review pending",
    'teaching.badgeTrial': "Verified teaching trial",
    'teaching.badgeTrialEnded': "Trial ended",
    'teaching.badgeSubscription': "Teacher subscription active",
    'teaching.badgeInactive': "Subscription inactive",
    'teaching.badgePaused': "Teaching paused",
    'teaching.badgeLearning': "Learning account",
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
    'teaching.stepsHeading': "अब के हुन्छ",
    'teaching.stepsIntro': "छोटो प्रारम्भिक शिक्षण प्रक्रिया।",
    'teaching.stepRequest': "अनुरोध",
    'teaching.stepRequestDetail': "तपाईंले के पढाउनुहुन्छ बताउनुहोस्।",
    'teaching.stepTry': "प्रयोग",
    'teaching.stepTryDetail': "दुईवटा प्रत्यक्ष कक्षा निःशुल्क लिनुहोस्।",
    'teaching.stepContinue': "जारी राख्नुहोस्",
    'teaching.stepContinueDetail': "परीक्षण अवधि सकिएपछि योजना छान्नुहोस्।",
    'teaching.learningStays': "शिक्षण प्रक्रिया चल्दा पनि तपाईंका सिकाइ कक्षाहरू उपलब्ध रहन्छन्।",
    'teaching.onboarding': "शिक्षक दर्ता प्रक्रिया",
    'teaching.aboutTeaching': "तपाईंको शिक्षणबारे बताउनुहोस्।",
    'teaching.twoAnswers': "दुई प्रश्नको उत्तर अनिवार्य छ। बाँकी प्रक्रियामा हामी सहयोग गर्छौं।",
    'teaching.context': "शिक्षणको प्रकार *",
    'teaching.chooseOne': "एउटा छान्नुहोस्",
    'teaching.school': "विद्यालय / कलेज",
    'teaching.coaching': "ट्युसन / कोचिङ",
    'teaching.tutor': "स्वतन्त्र शिक्षक",
    'teaching.peer': "सहपाठी / अध्ययन समूह",
    'teaching.other': "अन्य",
    'teaching.subject': "तपाईं के पढाउनुहुन्छ? *",
    'teaching.subjectPlaceholder': "जस्तै: DBMS, गणित",
    'teaching.learners': "सामान्य विद्यार्थी सङ्ख्या",
    'teaching.contact': "फोन / सम्पर्क",
    'teaching.optional': "ऐच्छिक",
    'teaching.sending': "अनुरोध पठाउँदैछ…",
    'teaching.submit': "शिक्षण अनुरोध पठाउनुहोस्",
    'teaching.received': "अनुरोध प्राप्त भयो · समीक्षामा छ",
    'teaching.coordinateTrial': "तपाईंको परीक्षण शिक्षणको व्यवस्था मिलाउँछौं।",
    'teaching.requestedDescription': "Kakshya टोलीले शिक्षण पहुँच सक्रिय नगरेसम्म तपाईंको खाता सिकाइ मोडमै रहन्छ। अनुरोध समीक्षामा हुँदा पनि तपाईं आफ्ना सिकाइ कक्षाहरू प्रयोग गर्न सक्नुहुन्छ।",
    'teaching.backClasses': "कक्षाहरूमा फर्कनुहोस्",
    'teaching.home': "गृहपृष्ठ",
    'teaching.support': "सहयोग",
    'teaching.declined': "अघिल्लो अनुरोध स्वीकृत भएन",
    'teaching.declinedDescription': "शिक्षण विवरण सच्याएर नयाँ अनुरोध पठाउन वा सहयोगका लागि Kakshya लाई सम्पर्क गर्न सक्नुहुन्छ।",
    'teaching.trial': "परीक्षण शिक्षण",
    'teaching.trialActive': "तपाईंको निःशुल्क परीक्षण सक्रिय छ।",
    'teaching.trialComplete': "तपाईंका निःशुल्क प्रत्यक्ष कक्षाहरू पूरा भए।",
    'teaching.trialActiveDescription': "वास्तविक विद्यार्थीहरूसँग परीक्षण गर्नुहोस्। तपाईंका सिकाइ कक्षाहरू पनि उपलब्ध रहन्छन्।",
    'teaching.trialCompleteDescription': "सिकाइ पहुँच जारी रहन्छ। योजना सक्रिय भएपछि शिक्षण फेरि सुरु हुन्छ।",
    'teaching.remainingOne': "{max} मध्ये {remaining} निःशुल्क प्रत्यक्ष कक्षा बाँकी",
    'teaching.remainingMany': "{max} मध्ये {remaining} निःशुल्क प्रत्यक्ष कक्षाहरू बाँकी",
    'teaching.createTrial': "परीक्षण कक्षा बनाउनुहोस्",
    'teaching.openTeaching': "शिक्षण कक्षा खोल्नुहोस्",
    'teaching.myLibrary': "मेरो पुस्तकालय",
    'teaching.active': "शिक्षण सक्रिय",
    'teaching.readyToTeach': "तपाईं पढाउन तयार हुनुहुन्छ।",
    'teaching.approvedDescription': "कक्षाहरू बनाउनुहोस्, पुनः प्रयोग गर्न मिल्ने सामग्री तयार गर्नुहोस् र प्रत्यक्ष कक्षा सञ्चालन गर्नुहोस्।",
    'teaching.createClass': "कक्षा बनाउनुहोस्",
    'teaching.viewTeaching': "शिक्षण कक्षाहरू हेर्नुहोस्",
    'teaching.paused': "शिक्षण रोकिएको छ",
    'teaching.pausedDescription': "शिक्षण अनुमति रोकिएको छ। सिकाइ कक्षा र सामग्री उपलब्ध छन्। पुनः सक्रिय गर्न सहयोग टोलीलाई सम्पर्क गर्नुहोस्।",
    'teaching.pageKicker': "शिक्षण",
    'teaching.pageTitle': "Kakshya मा पढाउनुहोस्।",
    'teaching.pageIntro': "एकपटक आवेदन दिनुहोस्, दुईवटा वास्तविक प्रत्यक्ष कक्षा परीक्षण गर्नुहोस्, र उपयोगी लागे मात्र जारी राख्नुहोस्।",
    'teaching.checkingPermissions': "सर्भरको अनुमति जाँच्दैछ",
    'teaching.checkingEligibility': "Django मार्फत शिक्षण योग्यता जाँच्दैछ…",
    'teaching.retryEligibility': "योग्यता फेरि जाँच्नुहोस्",
    'teaching.cachedNotAuthorization': "पहिले सुरक्षित गरिएको शिक्षण पहुँचले नयाँ कक्षा बनाउन वा सुरु गर्न अनुमति दिँदैन।",
    'teaching.badgeReview': "टोलीको समीक्षा बाँकी",
    'teaching.badgeTrial': "प्रमाणित परीक्षण शिक्षण",
    'teaching.badgeTrialEnded': "परीक्षण अवधि सकियो",
    'teaching.badgeSubscription': "शिक्षक सदस्यता सक्रिय",
    'teaching.badgeInactive': "सदस्यता निष्क्रिय",
    'teaching.badgePaused': "शिक्षण रोकिएको",
    'teaching.badgeLearning': "सिकाइ खाता",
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
