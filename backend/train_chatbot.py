"""Huấn luyện Intent Classification cho AI Chatbot (TF-IDF ký tự + Logistic Regression).
Chạy: python train_chatbot.py   -> trained_models/chatbot_model.pkl"""
import json, joblib, os
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.model_selection import cross_val_score

data = json.load(open("datasets/chatbot_intents.json", encoding="utf-8"))
X, y = [], []
for it in data["intents"]:
    for p in it["patterns"]:
        X.append(p.lower()); y.append(it["tag"])
        
model = make_pipeline(TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True),
                      LogisticRegression(max_iter=2000, C=10))
cv = cross_val_score(model, X, y, cv=3)
print(f"--> Cross-validation accuracy (3-fold): {cv.mean():.3f}")
model.fit(X, y)
os.makedirs("trained_models", exist_ok=True)
joblib.dump(model, "trained_models/chatbot_model.pkl")
print(f"--> [HOÀN THÀNH] {len(X)} câu mẫu, {len(set(y))} intent -> trained_models/chatbot_model.pkl")
