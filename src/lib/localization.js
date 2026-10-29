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
    'classes.workspace': "Workspace",
    'classes.heading': "Classes",
    'classes.intro': "Teach and learn from the same Kakshya account.",
    'classes.join': "Join class",
    'classes.create': "Create class",
    'classes.teachingRequest': "Teaching request",
    'classes.teachingAccess': "Teaching access",
    'classes.teachOn': "Teach on Kakshya",
    'classes.teaching': "Teaching",
    'classes.learning': "Learning",
    'classes.all': "All",
    'classes.filterLabel': "Filter classes by role",
    'classes.search': "Search classes",
    'classes.allClasses': "All classes",
    'classes.teachingClasses': "Teaching classes",
    'classes.learningClasses': "Learning classes",
    'classes.noTeaching': "No teaching classes yet",
    'classes.noLearning': "No learning classes yet",
    'classes.noClasses': "No classes yet",
    'classes.pausedPrivileges': "Teaching privileges are paused",
    'classes.joinHint': "Join a class with a code or invitation link.",
    'classes.noClassesHint': "Join a class to learn, or start teacher onboarding when you want to teach.",
    'classes.createHint': "Create a class when you are ready to bring learners in.",
    'classes.requestTeachingHint': "Request teaching access to start creating and running classes.",
    'classes.underReview': "Your teaching request is under review. You can keep learning while we review it.",
    'classes.pausedHint': "Your teaching access is currently paused. Your learning classes and materials are completely unaffected.",
    'classes.contactSupport': "Contact support",
    'classes.viewRequest': "View teaching request",
    'classes.classError': "Could not verify your class list. This is not confirmation that you have no classes.",
    'classes.retryClasses': "Retry loading classes",
    'classes.loadingClasses': "Fetching your joined and teaching classes…",
    'classes.noMatches': "No matching classes",
    'classes.clearSearch': "Clear search",
    'classes.trySearch': "Try another name or clear your search.",
    'classes.requestPanel': "Class access requests",
    'classes.requestsSeparate': "Requests are separate from joined classes.",
    'classes.refreshStatus': "Refresh status",
    'classes.checkingRequests': "Checking your class requests…",
    'classes.requestAgain': "Request again",
    'classes.checkRequest': "Check request",
    'classes.reviewInvitation': "Review invitation",
    'classes.awaitingApproval': "Awaiting teacher approval",
    'classes.requestDeclined': "Request declined",
    'classes.membershipPaused': "Membership paused",
    'classes.approvalRecorded': "Approval recorded — check class list",
    'classes.noMatchPrefix': "No classes match",
    'classes.noMatchSuffix': "in this view.",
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
    'classes.workspace': "कार्यस्थल",
    'classes.heading': "कक्षाहरू",
    'classes.intro': "एउटै Kakshya खाताबाट पढाउनुहोस् र सिक्नुहोस्।",
    'classes.join': "कक्षामा सामेल हुनुहोस्",
    'classes.create': "कक्षा बनाउनुहोस्",
    'classes.teachingRequest': "शिक्षण अनुरोध",
    'classes.teachingAccess': "शिक्षण पहुँच",
    'classes.teachOn': "Kakshya मा पढाउनुहोस्",
    'classes.teaching': "शिक्षण",
    'classes.learning': "सिकाइ",
    'classes.all': "सबै",
    'classes.filterLabel': "भूमिकाअनुसार कक्षा छान्नुहोस्",
    'classes.search': "कक्षाहरू खोज्नुहोस्",
    'classes.allClasses': "सबै कक्षाहरू",
    'classes.teachingClasses': "शिक्षण कक्षाहरू",
    'classes.learningClasses': "सिकाइ कक्षाहरू",
    'classes.noTeaching': "अहिलेसम्म शिक्षण कक्षा छैन",
    'classes.noLearning': "अहिलेसम्म सिकाइ कक्षा छैन",
    'classes.noClasses': "अहिलेसम्म कक्षा छैन",
    'classes.pausedPrivileges': "शिक्षण अनुमति रोकिएको छ",
    'classes.joinHint': "कक्षा कोड वा निमन्त्रणा लिङ्कबाट सामेल हुनुहोस्।",
    'classes.noClassesHint': "सिक्न कक्षामा सामेल हुनुहोस् वा पढाउन शिक्षक दर्ता सुरु गर्नुहोस्।",
    'classes.createHint': "विद्यार्थीहरूलाई सामेल गराउन तयार भएपछि कक्षा बनाउनुहोस्।",
    'classes.requestTeachingHint': "कक्षा बनाउन र चलाउन शिक्षण पहुँच अनुरोध गर्नुहोस्।",
    'classes.underReview': "तपाईंको शिक्षण अनुरोध समीक्षामा छ। यसबीच सिकाइ जारी राख्न सक्नुहुन्छ।",
    'classes.pausedHint': "शिक्षण पहुँच हाल रोकिएको छ। सिकाइ कक्षा र सामग्रीमा असर परेको छैन।",
    'classes.contactSupport': "सहयोगका लागि सम्पर्क गर्नुहोस्",
    'classes.viewRequest': "शिक्षण अनुरोध हेर्नुहोस्",
    'classes.classError': "कक्षाहरूको सूची पुष्टि गर्न सकिएन। यसको अर्थ कक्षा छैन भन्ने होइन।",
    'classes.retryClasses': "कक्षाहरू फेरि लोड गर्नुहोस्",
    'classes.loadingClasses': "तपाईंका सिकाइ र शिक्षण कक्षाहरू ल्याउँदैछ…",
    'classes.noMatches': "मेल खाने कक्षा भेटिएन",
    'classes.clearSearch': "खोजी हटाउनुहोस्",
    'classes.trySearch': "अर्को नाम खोज्नुहोस् वा खोजी हटाउनुहोस्।",
    'classes.requestPanel': "कक्षा पहुँचका अनुरोधहरू",
    'classes.requestsSeparate': "अनुरोधहरू सामेल भइसकेका कक्षाभन्दा अलग छन्।",
    'classes.refreshStatus': "अवस्था अद्यावधिक गर्नुहोस्",
    'classes.checkingRequests': "कक्षा अनुरोधहरू जाँच्दैछ…",
    'classes.requestAgain': "फेरि अनुरोध गर्नुहोस्",
    'classes.checkRequest': "अनुरोध जाँच्नुहोस्",
    'classes.reviewInvitation': "निमन्त्रणा हेर्नुहोस्",
    'classes.awaitingApproval': "शिक्षकको स्वीकृतिको प्रतीक्षामा",
    'classes.requestDeclined': "अनुरोध अस्वीकृत भयो",
    'classes.membershipPaused': "सदस्यता रोकिएको छ",
    'classes.approvalRecorded': "स्वीकृति दर्ता भयो — कक्षा सूची जाँच्नुहोस्",
    'classes.noMatchPrefix': "कुनै कक्षा मेल खाँदैन:",
    'classes.noMatchSuffix': "यस सूचीमा।",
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
