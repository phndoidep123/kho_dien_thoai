"""Dịch vụ phân loại cảm xúc phản hồi (TF-IDF + Naive Bayes) - mô hình từ train_sentiment.py."""
import joblib
from ..config import settings


class SentimentService:
    def __init__(self):
        self.model = None

    def load(self):
        p = settings.MODEL_DIR / "sentiment_model.pkl"
        if p.exists():
            self.model = joblib.load(p)
        return self.model is not None

    def predict(self, text: str) -> tuple[str, float]:
        if self.model is None and not self.load():
            return "neutral", 0.0  # chưa có mô hình: không gán nhãn tiêu cực nhầm
        proba = self.model.predict_proba([text])[0]
        i = int(proba.argmax())
        return str(self.model.classes_[i]), float(proba[i])


sentiment_service = SentimentService()
