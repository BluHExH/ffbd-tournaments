import type {PropsWithChildren} from "react";
import {ActivityIndicator,Pressable,StyleSheet,Text,View,type PressableProps} from "react-native";
import {theme} from "@/lib/theme";
import {translateUiText,useLanguage} from "@/lib/i18n";

export function Heading({children}:PropsWithChildren){
 const {language}=useLanguage();
 return <Text style={s.heading}>{translateUiText(children,language)}</Text>;
}
export function Subheading({children}:PropsWithChildren){
 const {language}=useLanguage();
 return <Text style={s.sub}>{translateUiText(children,language)}</Text>;
}
export function Muted({children}:PropsWithChildren){
 const {language}=useLanguage();
 return <Text style={s.muted}>{translateUiText(children,language)}</Text>;
}
export function Eyebrow({children}:PropsWithChildren){
 const {language}=useLanguage();
 return <Text style={s.eyebrow}>{translateUiText(children,language)}</Text>;
}
export function Card({children}:PropsWithChildren){return <View style={s.card}>{children}</View>}
export function Button({children,loading,disabled,...props}:PressableProps&{children:string;loading?:boolean}){
 const {language}=useLanguage();
 return <Pressable accessibilityRole="button" disabled={disabled||loading} style={({pressed})=>[s.button,(pressed||disabled||loading)&&{opacity:.72}]} {...props}>{loading?<ActivityIndicator color="#fff"/>:<Text style={s.buttonText}>{translateUiText(children,language)}</Text>}</Pressable>;
}
const s=StyleSheet.create({
 heading:{color:"#fff",fontSize:32,fontWeight:"900",letterSpacing:-.8},
 sub:{color:"#F8FAFC",fontSize:18,fontWeight:"800"},
 muted:{color:theme.muted,fontSize:13,lineHeight:20},
 eyebrow:{color:theme.accent,fontSize:11,fontWeight:"900",letterSpacing:1.7},
 card:{backgroundColor:"rgba(26,35,50,.82)",borderColor:theme.border,borderWidth:1,borderRadius:theme.radius,padding:16,gap:10},
 button:{backgroundColor:theme.accent,borderRadius:12,minHeight:48,paddingHorizontal:18,paddingVertical:13,alignItems:"center",justifyContent:"center",shadowColor:theme.accent,shadowOpacity:.25,shadowRadius:12,shadowOffset:{width:0,height:5},elevation:3},
 buttonText:{color:"#fff",fontWeight:"900",fontSize:15,letterSpacing:.2}
});
