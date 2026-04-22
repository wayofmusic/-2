import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

// Translations
const resources = {
  en: {
    translation: {
      "app_name": "SpeechPro",
      "login_with_google": "Login with Google",
      "logout": "Logout",
      "dashboard": "Dashboard",
      "coaching": "Video Coaching",
      "psychology": "Psychology",
      "settings": "Settings",
      "points": "Points",
      "check_in": "Check-in",
      "check_in_success": "Check-in successful! +10 Points",
      "already_checked_in": "Already checked in today.",
      "start_analysis": "Start Analysis",
      "upload_video": "Upload Video",
      "analysis_history": "Analysis History",
      "score": "Score",
      "tokens_cost": "Tokens Cost",
      "not_enough_points": "Not enough points. Need 20 points.",
      "psychology_chat": "Overcome Stage Fright",
      "type_message": "Type your message..."
    }
  },
  zh: {
    translation: {
      "app_name": "演说教练 SpeechPro",
      "login_with_google": "使用 Google 登录",
      "logout": "退出登录",
      "dashboard": "演讲者档案",
      "coaching": "视频点评",
      "psychology": "心理疏导",
      "settings": "设置与积分",
      "points": "积分",
      "check_in": "每日打卡",
      "check_in_success": "打卡成功！积分 +10",
      "already_checked_in": "今天已经打过卡了。",
      "start_analysis": "开始分析",
      "upload_video": "上传演讲视频",
      "analysis_history": "历史点评",
      "score": "评分",
      "tokens_cost": "消耗 Token",
      "not_enough_points": "积分不足，需要 20 积分。",
      "psychology_chat": "心理疏导聊天",
      "type_message": "输入您的情绪或困惑..."
    }
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: "zh", // Default to ZH
    fallbackLng: "en",
    interpolation: {
      escapeValue: false
    }
  });

export default i18n;
