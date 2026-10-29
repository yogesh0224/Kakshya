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
    'join.class': "Class",
    'join.classes': "Classes",
    'join.back': "Back",
    'join.learning': "Learning",
    'join.joinTitle': "Join a class",
    'join.joinHint': "Enter the class code your teacher shared with you.",
    'join.joinGuestHint': "Enter a class code or open an invitation link to find your class.",
    'join.classCode': "Class code",
    'join.codeLabel': "Code",
    'join.checking': "Checking…",
    'join.continue': "Continue",
    'join.memberHint': "If you already belong to the class, Kakshya will take you straight there.",
    'join.alreadyAccount': "Already have a Kakshya account?",
    'join.signIn': "Sign in",
    'join.signInTitle': "Sign in to join",
    'join.signInHint': "Use your Kakshya account so this class can be added to your learning workspace.",
    'join.createAccount': "Create account",
    'join.requestTitle': "Request class access",
    'join.requestHint': "A class teacher will approve your request before the class appears under Learning.",
    'join.joiningAs': "Joining as",
    'join.sending': "Sending…",
    'join.requestAccess': "Request access",
    'join.memberTitle': "You’re already in this class",
    'join.memberSubtitle': "This class is already part of your learning workspace.",
    'join.openClass': "Open class",
    'join.teacherTitle': "You already teach this class",
    'join.teacherSubtitle': "Open the teaching workspace instead of joining it as a learner.",
    'join.openTeaching': "Open teaching workspace",
    'join.pausedTitle': "Class membership paused",
    'join.declinedTitle': "Request declined",
    'join.existingTitle': "Request already sent",
    'join.sentTitle': "Request sent",
    'join.pausedSubtitle': "Your class membership is paused. Contact your teacher for help.",
    'join.declinedSubtitle': "Your teacher declined this join request. You can request again if appropriate.",
    'join.pendingSubtitle': "Kakshya checks the request while this tab is open and will open the class after approval.",
    'join.pausedStatus': "Access temporarily paused",
    'join.notApproved': "Not approved",
    'join.waiting': "Waiting for teacher approval",
    'join.pausedDetail': "Your teacher needs to restore access before you can join.",
    'join.declinedDetail': "Your access has not been granted. Contact the teacher if you need help.",
    'join.waitingDetail': "Request recorded by Kakshya. Keep studying elsewhere while the teacher reviews it.",
    'join.requestingAgain': "Requesting again…",
    'join.requestAgain': "Request again",
    'join.returnWorkspace': "Return to workspace",
    'join.invalidInvite': "That invite is no longer active. Check the class code or ask your teacher for a new invite.",
    'join.invalidClass': "We could not find an active class with that code. Check the code and try again.",
    'join.refreshFailed': "Could not refresh your approved class.",
    'join.statusFailed': "Could not check your request status.",
    'join.approvalRefreshFailed': "Approval confirmed, but class access could not refresh.",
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
    'join.class': "कक्षा",
    'join.classes': "कक्षाहरू",
    'join.back': "पछाडि",
    'join.learning': "सिकाइ",
    'join.joinTitle': "कक्षामा सामेल हुनुहोस्",
    'join.joinHint': "शिक्षकले दिनुभएको कक्षा कोड लेख्नुहोस्।",
    'join.joinGuestHint': "कक्षा फेला पार्न कक्षा कोड लेख्नुहोस् वा निमन्त्रणाको लिङ्क खोल्नुहोस्।",
    'join.classCode': "कक्षा कोड",
    'join.codeLabel': "कोड",
    'join.checking': "जाँच हुँदैछ…",
    'join.continue': "अगाडि बढ्नुहोस्",
    'join.memberHint': "तपाईं पहिले नै यो कक्षामा हुनुहुन्छ भने Kakshya ले सिधै कक्षामा लैजान्छ।",
    'join.alreadyAccount': "पहिलेदेखि Kakshya खाता छ?",
    'join.signIn': "साइन इन",
    'join.signInTitle': "सामेल हुन साइन इन गर्नुहोस्",
    'join.signInHint': "यो कक्षा सिकाइ कार्यक्षेत्रमा थप्न आफ्नो Kakshya खाताबाट साइन इन गर्नुहोस्।",
    'join.createAccount': "खाता बनाउनुहोस्",
    'join.requestTitle': "कक्षामा पहुँच माग्नुहोस्",
    'join.requestHint': "सिकाइमा कक्षा देखिनुअघि शिक्षकले तपाईंको अनुरोध स्वीकृत गर्नुपर्छ।",
    'join.joiningAs': "यस रूपमा सामेल हुँदै",
    'join.sending': "पठाउँदैछ…",
    'join.requestAccess': "पहुँच माग्नुहोस्",
    'join.memberTitle': "तपाईं पहिले नै यो कक्षामा हुनुहुन्छ",
    'join.memberSubtitle': "यो कक्षा तपाईंको सिकाइ कार्यक्षेत्रमा पहिले नै छ।",
    'join.openClass': "कक्षा खोल्नुहोस्",
    'join.teacherTitle': "तपाईं पहिले नै यो कक्षा पढाउनुहुन्छ",
    'join.teacherSubtitle': "विद्यार्थीका रूपमा सामेल हुनुभन्दा शिक्षण कार्यक्षेत्र खोल्नुहोस्।",
    'join.openTeaching': "शिक्षण कार्यक्षेत्र खोल्नुहोस्",
    'join.pausedTitle': "कक्षाको सदस्यता रोकिएको छ",
    'join.declinedTitle': "अनुरोध अस्वीकृत भयो",
    'join.existingTitle': "अनुरोध पहिले नै पठाइएको छ",
    'join.sentTitle': "अनुरोध पठाइयो",
    'join.pausedSubtitle': "कक्षाको सदस्यता रोकिएको छ। सहयोगका लागि शिक्षकलाई सम्पर्क गर्नुहोस्।",
    'join.declinedSubtitle': "शिक्षकले तपाईंको अनुरोध अस्वीकार गर्नुभयो। आवश्यक भए फेरि अनुरोध गर्न सक्नुहुन्छ।",
    'join.pendingSubtitle': "यो ट्याब खुला हुँदा Kakshya ले अनुरोध जाँच गर्छ र स्वीकृत भएपछि कक्षा खोल्छ।",
    'join.pausedStatus': "पहुँच अस्थायी रूपमा रोकिएको छ",
    'join.notApproved': "स्वीकृत भएको छैन",
    'join.waiting': "शिक्षकको स्वीकृतिको प्रतीक्षामा",
    'join.pausedDetail': "सामेल हुनुअघि शिक्षकले तपाईंको पहुँच पुनः सक्रिय गर्नुपर्छ।",
    'join.declinedDetail': "तपाईंलाई पहुँच दिइएको छैन। सहयोग चाहिए शिक्षकलाई सम्पर्क गर्नुहोस्।",
    'join.waitingDetail': "Kakshya ले अनुरोध दर्ता गरेको छ। शिक्षकले समीक्षा गर्दा अन्य सामग्री पढ्न सक्नुहुन्छ।",
    'join.requestingAgain': "फेरि अनुरोध पठाउँदैछ…",
    'join.requestAgain': "फेरि अनुरोध गर्नुहोस्",
    'join.returnWorkspace': "कार्यस्थलमा फर्कनुहोस्",
    'join.invalidInvite': "यो निमन्त्रणा अब सक्रिय छैन। कक्षा कोड जाँच्नुहोस् वा शिक्षकसँग नयाँ निमन्त्रणा माग्नुहोस्।",
    'join.invalidClass': "यो कोडबाट सक्रिय कक्षा फेला परेन। कोड जाँचेर फेरि प्रयास गर्नुहोस्।",
    'join.refreshFailed': "स्वीकृत कक्षा अद्यावधिक गर्न सकिएन।",
    'join.statusFailed': "अनुरोधको अवस्था जाँच्न सकिएन।",
    'join.approvalRefreshFailed': "अनुरोध स्वीकृत भयो तर कक्षाको पहुँच अद्यावधिक भएन।",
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
