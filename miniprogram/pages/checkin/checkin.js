const { ensureLogin } = require('../../utils/auth')
const { checkIn, fetchMe } = require('../../utils/api')
const { applyChromeTheme } = require('../../utils/theme')

// 21 天阶梯奖励映射：与后端 users.py check_in 保持一致
// 返回 [baseReward, bonus]，dayInCycle ∈ [1, 21]
function rewardForDay(dayInCycle) {
  if (dayInCycle <= 6) return [10, 0]
  if (dayInCycle === 7) return [10, 100]
  if (dayInCycle <= 13) return [20, 0]
  if (dayInCycle === 14) return [20, 200]
  if (dayInCycle <= 20) return [30, 0]
  return [30, 300] // 21
}

function dayInCycle(checkInCount) {
  // 与后端公式保持一致：day_in_cycle = (count % 21) + 1
  return (checkInCount % 21) + 1
}

function buildWeekDays(streakDays, checkedInToday) {
  const today = new Date()
  const weekdayLabels = ['日', '一', '二', '三', '四', '五', '六']
  const day = today.getDay() //0=周日
  //把今天放到第4 位（中间），展示更平衡;从后往前推6 天
  const center = 3
  const items = []
  for (let i = 0; i < 7; i++) {
    const offset = i - center
    const d = new Date(today)
    d.setDate(today.getDate() + offset)
    const isToday = offset === 0
    const isPast = offset < 0
    const label = isToday ? '今' : weekdayLabels[d.getDay()]
    const rewardIdx = Math.min(Math.max(streakDays, 0), 20) // 0..20
    const baseAndBonus = rewardForDay(rewardIdx + 1)
    const reward = baseAndBonus[0]
    const bonus = baseAndBonus[1]
    let state = 'future'
    if (isPast && streakDays > 0) state = 'done'
    else if (isPast && streakDays === 0) state = 'missed'
    if (isToday) state = checkedInToday ? 'done' : 'today'
    items.push({
      label,
      state,
      reward,
      bonus,
      rewardText: bonus ? `+${reward}+${bonus}` : `+${reward}`
    })
  }
  return items
}

function formatLocalDate(ts) {
 if (!ts) return ''
 const d = new Date(ts)
 if (isNaN(d.getTime())) return ''
 const pad = (n) => (n <10 ? '0' + n : '' + n)
 return `${d.getMonth() +1}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function buildMockHistory(user, todayReward, todayBase, todayBonus) {
  //后端暂无积分流水接口 -> 用本地最近一次签到构造示例,真实接入后替换
  const items = []
  if (user && user.lastCheckInAt) {
    items.push({
      id: 'last-checkin',
      title: '每日签到奖励',
      timeText: formatLocalDate(user.lastCheckInAt),
      points: todayReward || 10
    })
  }
  if (todayBonus && todayBonus > 0) {
    items.push({
      id: 'streak-bonus',
      title: `连续打卡第 ${streakDayInCycle(user.checkInCount || 0)} 天大奖`,
      timeText: '近期',
      points: todayBonus
    })
  }
  return items
}

function streakDayInCycle(count) {
  return ((count - 1) % 21) + 1
}

Page({
 data: {
 themeClass: 'theme-light',
 user: null,
 checkingIn: false,
 checkedInToday: false,
 todayReward:10,
 streakDays:0,
 weekDays: [],
    tasks: [
      { id: 'daily', icon: '☀️', title: '每日签到', desc: '今日奖励 +积分（阶梯式）', reward: 0, done: false },
      { id: 'speech', icon: '✍️', title: '生成1 篇讲稿', desc: '使用讲稿生成功能', reward: 20, done: false },
      { id: 'video', icon: '🎬', title: '完成1 次视频测评', desc: '上传你的演讲视频', reward: 30, done: false },
      { id: 'share', icon: '🤝', title: '邀请好友', desc: '邀请1 位新用户注册', reward: 50, done: false }
    ],
 history: []
 },

 onShow() {
 const app = getApp()
 if (app.getThemeState) {
 this.setData(app.getThemeState())
 applyChromeTheme(app.getThemeState().activeTheme || 'light')
 }
 if (app.globalData.user) {
 this.applyUser(app.globalData.user)
 } else {
 ensureLogin().then(({ user }) => this.applyUser(user)).catch(() => {
 this.setData({ user: null })
 })
 }
 },

 onPullDownRefresh() {
 this.refresh().finally(() => wx.stopPullDownRefresh())
 },

applyUser(user) {
  if (!user) {
    this.setData({ user: null, history: [], weekDays: buildWeekDays(0, false) })
    return
  }
  const today = new Date()
  const last = user.lastCheckInAt ? new Date(user.lastCheckInAt) : null
  const checkedInToday = !!(last && last.getFullYear() === today.getFullYear()
    && last.getMonth() === today.getMonth()
    && last.getDate() === today.getDate())

  const currentCount = user.checkInCount || 0
  // 周期内第几天 = count % 21 + 1 (count 已是打卡后值，与后端 check_in 之后的状态一致)
  const streakDays = ((currentCount - 1) % 21) + 1
  // 今天的奖励：
  //   - 已签到：基于当前 count (今天打卡的最终 count) 算
  //   - 未签到：基于当前 count (打卡后会是 count+1) 算，即 dayInCycle(count+1) = (count % 21) + 1
  const dayForReward = checkedInToday
    ? ((currentCount - 1) % 21) + 1
    : (currentCount % 21) + 1
  const [todayBase, todayBonus] = rewardForDay(dayForReward)
  const todayReward = todayBase + todayBonus

  this.setData({
    user,
    checkedInToday,
    todayReward,
    todayBase,
    todayBonus,
    streakDays,
    weekDays: buildWeekDays(streakDays, checkedInToday),
    history: buildMockHistory(user, todayReward, todayBase, todayBonus),
    tasks: this.computeTasksDone(user, streakDays, checkedInToday, todayReward)
  })
},

  computeTasksDone(user, streakDays, checkedInToday, todayReward) {
    //只有「每日签到」可以靠当前数据确定完成,其他任务需要后端/前端埋点,先按本地规则估算
    return (this.data.tasks || []).map((t) => {
      if (t.id === 'daily') {
        return Object.assign({}, t, {
          done: checkedInToday,
          reward: todayReward || 0,
          desc: checkedInToday ? `今日已领 +${todayReward || 0}` : `今日可领 +${todayReward || 0}`
        })
      }
      return Object.assign({}, t, { done: false })
    })
  },

 refresh() {
 return ensureLogin()
 .then(() => fetchMe())
 .then((user) => {
 getApp().globalData.user = user
 this.applyUser(user)
 })
 },

  doCheckIn() {
    if (this.data.checkingIn || this.data.checkedInToday) return
    this.setData({ checkingIn: true })
    checkIn().then((user) => {
      getApp().globalData.user = user
      this.applyUser(user)
      const bonus = this.data.todayBonus || 0
      if (bonus > 0) {
        wx.showToast({ title: `签到成功 +${this.data.todayBase} 大奖 +${bonus}`, icon: 'success' })
      } else {
        wx.showToast({ title: `签到成功 +${this.data.todayBase}`, icon: 'success' })
      }
    }).catch((err) => {
      wx.showModal({ title: '签到失败', content: err.message || '请稍后重试', showCancel: false })
    }).finally(() => this.setData({ checkingIn: false }))
  },

 goTask(e) {
 const id = e.currentTarget.dataset.id
 const routes = {
 speech: '/pages/speech-chat/speech-chat',
 video: '/pages/video/video'
 }
 const url = routes[id]
 if (!url) {
 wx.showToast({ title: '该任务即将上线', icon: 'none' })
 return
 }
 wx.switchTab({ url })
 },

 goPricing() { wx.navigateTo({ url: '/pages/pricing/pricing' }) }
})
