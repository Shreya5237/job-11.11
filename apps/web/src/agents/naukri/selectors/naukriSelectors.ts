export const NAUKRI_SELECTORS = {
  jobDetail: {
    title: [
      'h1.styles_jd-header-title__rZwM1',
      'h1.jd-header-title',
      '[class*="jd-header-title"]',
      'header h1',
      'h1',
    ],
    company: [
      '.styles_jd-header-comp-name__MvqAI a',
      '.jd-header-comp-name a',
      '[class*="jd-header-comp-name"]',
      'a.comp-name',
    ],
    location: [
      '.styles_jhc__loc___Du2H',
      '.loc a',
      '[class*="jhc__loc"]',
      '.location',
    ],
    experience: [
      '.styles_jhc__exp__k_giM',
      '.exp',
      '[class*="jhc__exp"]',
    ],
    salary: [
      '.styles_jhc__salary__jdfEC',
      '.salary',
      '[class*="jhc__salary"]',
    ],
    description: [
      '.styles_JDC__dang-inner-html__h0K4t',
      '.dang-inner-html',
      '[class*="JDC__dang-inner-html"]',
      '.job-desc',
    ],
    applyButton: [
      '#apply-button',
      'button[id*="apply"]',
      'button[class*="apply-button"]',
      '.apply-btn',
    ],
  },
  questionnaireModal: {
    container: '[class*="chatbot"], .apply-modal, [role="dialog"]',
    questionPrompt: '[class*="botMsg"], .question-text, label',
    textInput: 'input[type="text"], input[type="number"], textarea',
    submitButton: 'button[type="submit"], button[class*="send"], button[class*="submit"]',
  },
  guards: {
    captchaSelectors: [
      'iframe[src*="captcha"]',
      'iframe[src*="recaptcha"]',
      '[id*="captcha"]',
      '.g-recaptcha',
    ],
    loginWallSelectors: [
      '.login-layer',
      'form[action*="nlogin"]',
      'input[name="password"]',
    ],
  },
} as const;
