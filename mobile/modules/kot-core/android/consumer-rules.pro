# WebRTC (звонки): к этим классам обращается библиотека на C++, по именам. Своих правил у неё нет, и R8 выбросил бы
# или переименовал то, чего не видит в коде на Java
-keep class org.webrtc.** { *; }
-keep class org.jni_zero.** { *; }
-dontwarn org.webrtc.**
-dontwarn org.jni_zero.**
