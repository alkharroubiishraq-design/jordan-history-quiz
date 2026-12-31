# GEMINI_KEY=... python3 tts.py out/voice.wav [voice] [model]   (key is read from the environment only)
import os,sys,json,base64,urllib.request,wave,re
L=["لِتر واحد من زيت الزيتون يحتاج نحو خمسة كيلوغرامات من الزيتون.","تبدأ الرحلة في الخريف، حين تُهَزُّ الأغصان فيتساقط الثمر على الشِّباك.","في المعصرة، يسحب تيارُ هواءٍ الأوراقَ والأغصان الصغيرة.","ثم يغسل الماء ما بقي من غبار وتراب.","تُطحَن الحبة كاملة، بلُبّها ونواتها، حتى تصبح عجينة.","تُقلَّب العجينة ببطء من نصف ساعة إلى ساعة، فتتجمع قطرات الزيت الدقيقة.","ولحفظ النكهة، تبقى الحرارة في العصر البارد عند سبعٍ وعشرين درجة أو أقل.","يدور جهاز الطرد المركزي آلاف الدورات في الدقيقة، فينفصل الزيت عن الماء والتُّفْل.","ثم تُفحَص العيّنة: الزيت البِكر الممتاز لا تتجاوز حموضته ثمانية أعشار بالمئة.","وأخيرًا يُعبَّأ في زجاج داكن يحميه من الضوء، من الغصن إلى مائدتك."]
out=sys.argv[1];voice=sys.argv[2] if len(sys.argv)>2 else "Charon";model=sys.argv[3] if len(sys.argv)>3 else "gemini-3.8-flash-tts"
p="اقرأ النص التالي بالعربية الفصحى المبسطة، بصوت راوٍ وثائقي هادئ ودافئ وواثق، بإيقاع متوسط، مع وقفة واضحة مدتها ثانية كاملة بين كل فقرة والتي تليها:\n\n"+"\n\n".join(L)
b={"contents":[{"parts":[{"text":p}]}],"generationConfig":{"responseModalities":["AUDIO"],"speechConfig":{"voiceConfig":{"prebuiltVoiceConfig":{"voiceName":voice}}}}}
r=urllib.request.Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",json.dumps(b).encode(),{"content-type":"application/json","x-goog-api-key":os.environ["GEMINI_KEY"]})
try:d=json.load(urllib.request.urlopen(r,timeout=150))
except urllib.error.HTTPError as e:sys.exit(f"HTTP {e.code}: {e.read().decode()[:600]}")
q=[x["inlineData"] for x in d["candidates"][0]["content"]["parts"] if "inlineData" in x][0];raw=base64.b64decode(q["data"]);print(q["mimeType"],d.get("usageMetadata"))
if raw[:4]==b"RIFF":open(out,"wb").write(raw)
else:
  w=wave.open(out,"wb");w.setnchannels(1);w.setsampwidth(2);w.setframerate(int((re.search(r"rate=(\d+)",q["mimeType"]) or [0,24000])[1]));w.writeframes(raw);w.close()
