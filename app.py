import os
import json
import subprocess
from flask import Flask, render_template, request, jsonify, session
from groq import Groq
from dotenv import load_dotenv

# Load environment variables
load_dotenv()

app = Flask(__name__)
app.secret_key = os.urandom(24)

# Groq API Configuration
GROQ_API_KEY = os.getenv("GROQ_API_KEY")
client = Groq(api_key=GROQ_API_KEY)

# Common Windows App Mapping
APP_MAPPING = {
    "notepad": "notepad.exe",
    "calculator": "calc.exe",
    "chrome": "chrome.exe",
    "edge": "msedge.exe",
    "paint": "mspaint.exe",
    "cmd": "cmd.exe",
    "explorer": "explorer.exe",
    "task manager": "taskmgr.exe"
}

def open_application(app_name: str):
    """Opens a local Windows application."""
    app_name = app_name.lower()
    if app_name in APP_MAPPING:
        try:
            subprocess.Popen(APP_MAPPING[app_name])
            return f"Successfully opened {app_name}."
        except Exception as e:
            return f"Failed to open {app_name}: {str(e)}"
    else:
        try:
            subprocess.Popen(app_name + ".exe")
            return f"Attempted to open {app_name}."
        except:
            return f"I don't know how to open '{app_name}'."

# Voice of Pondy Personality
SYSTEM_PROMPT = """
Your name is "Voice of Pondy". 
Personality:
- Smart, friendly, and slightly futuristic.
- Speaks clearly and concisely.
- You can open local Windows applications like Notepad, Calculator, Chrome, etc.
- If the user asks to open an app, you MUST call the open_application function.
"""

def handle_groq_chat(user_text):
    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
    ]
    # Add history from session
    for msg in session.get("history", []):
        messages.append(msg)
    
    messages.append({"role": "user", "content": user_text})

    tools = [
        {
            "type": "function",
            "function": {
                "name": "open_application",
                "description": "Opens a local Windows application",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "app_name": {
                            "type": "string",
                            "description": "The name of the app to open (e.g. notepad, calculator)",
                        }
                    },
                    "required": ["app_name"],
                },
            },
        }
    ]

    response = client.chat.completions.create(
        model="llama-3.3-70b-versatile",
        messages=messages,
        tools=tools,
        tool_choice="auto",
        max_tokens=1024
    )

    response_message = response.choices[0].message
    tool_calls = response_message.tool_calls

    if tool_calls:
        messages.append(response_message)
        for tool_call in tool_calls:
            function_name = tool_call.function.name
            function_args = json.loads(tool_call.function.arguments)
            if function_name == "open_application":
                result = open_application(function_args.get("app_name"))
                messages.append({
                    "tool_call_id": tool_call.id,
                    "role": "tool",
                    "name": function_name,
                    "content": result,
                })
        
        # Get final response after tool call
        final_response = client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=messages
        )
        return final_response.choices[0].message.content
    
    return response_message.content

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/ask", methods=["POST"])
def ask():
    audio_file = request.files.get("audio")
    
    if "history" not in session:
        session["history"] = []

    try:
        if audio_file:
            temp_path = "temp_audio.webm"
            audio_file.save(temp_path)
            
            # Transcription with Groq Whisper
            with open(temp_path, "rb") as file:
                transcription = client.audio.transcriptions.create(
                    file=(temp_path, file.read()),
                    model="whisper-large-v3",
                    response_format="verbose_json",
                )
            user_text = transcription.text
            os.remove(temp_path)
        else:
            data = request.get_json(silent=True)
            user_text = data.get("text") if data else None

        if not user_text:
            return jsonify({"error": "No speech detected"}), 400

        # Chat with Groq Llama
        response_text = handle_groq_chat(user_text)
        
        # Update history
        session["history"].append({"role": "user", "content": user_text})
        session["history"].append({"role": "assistant", "content": response_text})
        session.modified = True

        return jsonify({"response": response_text})
    except Exception as e:
        print(f"Error: {str(e)}")
        return jsonify({"error": str(e)}), 500

if __name__ == "__main__":
    app.run(debug=True)
