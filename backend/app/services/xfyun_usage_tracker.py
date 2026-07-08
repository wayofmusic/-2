"""
Xunfei API usage monitoring
Track daily API calls to understand actual needs
"""
import logging
from datetime import datetime, timedelta
from typing import Optional

logger = logging.getLogger(__name__)

class XunfeiUsageTracker:
    """Track Xunfei API usage"""
    
    def __init__(self):
        self.daily_calls = {}
        self.daily_limit = 500
    
    def record_call(self):
        """Record an API call"""
        today = datetime.now().date()
        if today not in self.daily_calls:
            self.daily_calls[today] = 0
        self.daily_calls[today] += 1
        
        # Log warning if approaching limit
        if self.daily_calls[today] >= self.daily_limit * 0.8:
            logger.warning(f"Approaching daily limit: {self.daily_calls[today]}/{self.daily_limit}")
    
    def get_remaining_quota(self) -> int:
        """Get remaining quota for today"""
        today = datetime.now().date()
        used = self.daily_calls.get(today, 0)
        return max(0, self.daily_limit - used)
    
    def is_quota_available(self) -> bool:
        """Check if quota is available"""
        return self.get_remaining_quota() > 0

# Global tracker instance
usage_tracker = XunfeiUsageTracker()
