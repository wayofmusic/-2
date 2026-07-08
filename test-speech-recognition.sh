#!/bin/bash
# SpeechPro 语音识别测试脚本

echo "=== SpeechPro 语音识别配置检查 ==="
echo ""

# 1. 检查后端服务
echo "1. 检查后端服务状态..."
systemctl is-active speechpro-api.service
if [ $? -eq 0 ]; then
    echo "   ✓ 后端服务运行正常"
else
    echo "   ✗ 后端服务未运行"
fi
echo ""

# 2. 检查讯飞配置
echo "2. 检查讯飞配置..."
cd /opt/speechpro/backend
if grep -q "^XFYUN_APPID=047347d2" .env; then
    echo "   ✓ APPID 已配置"
else
    echo "   ✗ APPID 未配置或错误"
fi

if grep -q "^XFYUN_API_SECRET=" .env; then
    echo "   ✓ APISecret 已配置"
else
    echo "   ✗ APISecret 未配置"
fi

if grep -q "^XFYUN_API_KEY=" .env; then
    echo "   ✓ APIKey 已配置"
else
    echo "   ✗ APIKey 未配置"
fi
echo ""

# 3. 检查 WebSocket 端点
echo "3. 检查 WebSocket 端点..."
if curl -s http://127.0.0.1:8000/api/health | grep -q "ok"; then
    echo "   ✓ API 健康检查通过"
else
    echo "   ✗ API 健康检查失败"
fi
echo ""

# 4. 检查前端部署
echo "4. 检查前端部署..."
if [ -f /var/www/speechpro/assets/index-DtVJ50jb.js ]; then
    echo "   ✓ 前端资源已部署"
else
    echo "   ✗ 前端资源未找到"
fi
echo ""

# 5. 检查最近的错误日志
echo "5. 检查最近的错误日志..."
journalctl -u speechpro-api.service --since "5 minutes ago" | grep -i error | tail -3
if [ $? -ne 0 ]; then
    echo "   ✓ 无错误日志"
fi
echo ""

echo "=== 检查完成 ==="
echo ""
echo "如果所有检查都通过，请访问："
echo "https://speech.xuebage.top"
echo ""
echo "测试步骤："
echo "1. 登录账号"
echo "2. 进入'演说讲稿生成'页面"
echo "3. 点击麦克风图标"
echo "4. 允许麦克风权限"
echo "5. 开始说话测试"
