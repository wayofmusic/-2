const { ensureLogin } = require('../../utils/auth')
const { createWechatJsapiOrder, fetchPaymentOrder, fetchMe } = require('../../utils/api')

const PRODUCTS = [
  {
    code: 'vip_yearly',
    type: 'vip',
    name: 'VIP 年费会员',
    price: '¥299',
    badge: '推荐',
    desc: 'VIP 顺延 1 年，并赠送 3000 积分',
    features: ['讲稿/心理对话低消耗', '视频测评会员价', '续费自动顺延', '赠送 3000 积分']
  },
  { code: 'points_100', type: 'points', name: '100 积分', price: '¥10', desc: '适合轻量体验', features: ['到账 100 积分'] },
  { code: 'points_300', type: 'points', name: '300 积分', price: '¥29', desc: '日常练习更划算', features: ['到账 300 积分'] },
  { code: 'points_1200', type: 'points', name: '1200 积分', price: '¥99', desc: '高频训练推荐', features: ['到账 1200 积分'] }
]

Page({
  data: {
    themeClass: 'theme-light',
    user: null,
    products: PRODUCTS,
    payingCode: '',
    hasPaying: false,
    activeOrder: null,
    activeOutTradeNo: ''
  },

  onShow() {
    const app = getApp()
    if (app.getThemeState) this.setData(app.getThemeState())
    ensureLogin().then(({ user }) => this.setData({ user })).catch(() => {
      wx.navigateTo({ url: '/pages/login/login' })
    })
  },

  startPay(e) {
    const code = e.currentTarget.dataset.code
    if (!code || this.data.payingCode) return
    this.setData({ payingCode: code, hasPaying: true })
    createWechatJsapiOrder(code)
      .then((res) => {
        const order = res.order
        const params = res.payment_params
        if (!params) throw new Error('后端未返回微信支付参数')
        this.setData({ activeOrder: order, activeOutTradeNo: order.out_trade_no })
        return this.requestPayment(params, order.out_trade_no)
      })
      .catch((err) => {
        wx.showModal({
          title: '支付暂不可用',
          content: err.message || '请稍后重试；如果后台尚未配置微信商户号/APIv3 密钥，也会出现这个提示。',
          showCancel: false
        })
      })
      .finally(() => this.setData({ payingCode: '', hasPaying: false }))
  },

  requestPayment(params, outTradeNo) {
    return new Promise((resolve, reject) => {
      wx.requestPayment({
        timeStamp: params.timeStamp,
        nonceStr: params.nonceStr,
        package: params.package,
        signType: params.signType || 'RSA',
        paySign: params.paySign,
        success: () => {
          wx.showToast({ title: '支付处理中', icon: 'success' })
          this.refreshOrder(outTradeNo)
          resolve()
        },
        fail: (err) => {
          if ((err.errMsg || '').includes('cancel')) {
            wx.showToast({ title: '已取消支付', icon: 'none' })
            resolve()
          } else {
            reject(new Error(err.errMsg || '微信支付失败'))
          }
        }
      })
    })
  },

  refreshOrder(input) {
    const outTradeNo = typeof input === 'string' ? input : (input && input.currentTarget && input.currentTarget.dataset.trade) || this.data.activeOutTradeNo
    if (!outTradeNo) return
    fetchPaymentOrder(outTradeNo, true)
      .then((res) => {
        const order = res.order
        this.setData({ activeOrder: order, activeOutTradeNo: order.out_trade_no })
        if (order.status === 'paid') {
          return fetchMe().then((user) => {
            getApp().globalData.user = user
            this.setData({ user })
            wx.showModal({ title: '支付成功', content: 'VIP/积分已到账。', showCancel: false })
          })
        }
        wx.showToast({ title: '等待支付回调', icon: 'none' })
        return null
      })
      .catch((err) => wx.showModal({ title: '查询失败', content: err.message || '请稍后在我的页面刷新资料', showCancel: false }))
  }
})
