import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";
import { AlipaySdk } from 'alipay-sdk';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Lazy Alipay SDK initialization
  let alipaySdk: AlipaySdk | null = null;
  const getAlipaySdk = () => {
    if (!alipaySdk) {
      if (!process.env.ALIPAY_APP_ID) {
        throw new Error("ALIPAY_APP_ID environment variable is required");
      }
      alipaySdk = new AlipaySdk({
        appId: process.env.ALIPAY_APP_ID,
        privateKey: process.env.ALIPAY_PRIVATE_KEY || '',
        alipayPublicKey: process.env.ALIPAY_PUBLIC_KEY || '',
        gateway: process.env.ALIPAY_GATEWAY || 'https://openapi.alipay.com/gateway.do',
      });
    }
    return alipaySdk;
  };

  // API Routes
  app.post("/api/payment/create", async (req, res) => {
    try {
      const { type, amount, userId } = req.body;
      const sdk = getAlipaySdk();

      const outTradeNo = `order_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
      const subject = type === 'vip' ? '演说大师 - VIP年费会员' : '演说大师 - 积分充值';

      const result = sdk.pageExec('alipay.trade.page.pay', {
        method: 'GET',
        returnUrl: process.env.ALIPAY_RETURN_URL,
        notifyUrl: process.env.ALIPAY_NOTIFY_URL,
        bizContent: {
          outTradeNo,
          productCode: 'FAST_INSTANT_TRADE_PAY',
          totalAmount: amount.toString(),
          subject,
          body: JSON.stringify({ userId, type }),
        },
      });

      res.json({ url: result });
    } catch (error: any) {
      console.error('Payment creation error:', error);
      res.status(500).json({ error: error.message || "支付系统暂未配置" });
    }
  });

  // Notify URL for Alipay (webhook)
  app.post("/api/payment/notify", express.urlencoded({ extended: true }), async (req, res) => {
    try {
      const postData = req.body;
      const sdk = getAlipaySdk();
      const isValid = sdk.checkNotifySign(postData);
      
      if (isValid) {
        // Here you would find the user and update their tier/points in Firestore
        // This requires firebase-admin which isn't set up yet, and we can't do real DB updates safely here without it.
        // For now, we acknowledge the notification.
        console.log('Alipay Notification received and verified:', postData);
        res.send('success');
      } else {
        res.send('fail');
      }
    } catch (error) {
       console.error('Notify error:', error);
       res.send('fail');
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Alipay integration active on /api/payment/create`);
  });
}

startServer();
