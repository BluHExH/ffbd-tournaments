import {useCallback,useEffect,useState} from "react";
import {ActivityIndicator,Pressable,View} from "react-native";
import {router} from "expo-router";
import {Button,Card,Heading,Muted} from "@/components/UI";
import {TranslatedText as Text} from "@/components/TranslatedText";
import {Screen} from "@/components/Screen";
import {supabase} from "@/lib/supabase";
import {useLanguage} from "@/lib/i18n";

const money=(paisa:number)=>"৳"+(Number(paisa||0)/100).toLocaleString("en-BD",{minimumFractionDigits:2,maximumFractionDigits:2});
export default function Wallet(){
 const {language}=useLanguage();
 const [balance,setBalance]=useState(0);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState("");
 const load=useCallback(async()=>{
  if(!supabase){setError("App connection is not configured.");setLoading(false);return}
  setLoading(true);setError("");
  const {data:user,error:userError}=await supabase.auth.getUser();
  if(userError||!user.user){setBalance(0);setError(language==="bn"?"ওয়ালেট দেখতে লগইন করুন।":"Sign in to view your wallet.");setLoading(false);return}
  const {data,error}=await supabase.from("wallet_accounts").select("balance_paisa").eq("user_id",user.user.id).maybeSingle();
  if(error)setError(error.message);
  setBalance(Number(data?.balance_paisa??0));
  setLoading(false);
 },[language]);
 useEffect(()=>{void load()},[load]);
 return <Screen onRefresh={load}>
  <Muted>{language==="bn"?"আপনার ওয়ালেট":"YOUR WALLET"}</Muted>
  <Heading>{language==="bn"?"মোট ব্যালেন্স":"My Wallet"}</Heading>
  <Card>
   <Muted>{language==="bn"?"সর্বমোট ব্যালেন্স":"TOTAL BALANCE"}</Muted>
   {loading?<ActivityIndicator/>:<Heading>{money(balance)}</Heading>}
   <Button onPress={()=>void load()} disabled={loading}>{language==="bn"?"রিফ্রেশ":"REFRESH"}</Button>
  </Card>
  <View style={{flexDirection:"row",gap:10}}>
   <Pressable onPress={()=>router.push("/profile/add-money" as never)} style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:12,backgroundColor:"#FF5C00",paddingHorizontal:10}}><Text style={{color:"#fff",fontWeight:"900"}}>{language==="bn"?"Add Money":"ADD MONEY"}</Text></Pressable>
   <Pressable onPress={()=>router.push("/profile/withdraw" as never)} style={{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",borderRadius:12,borderWidth:1,borderColor:"#FF5C00",paddingHorizontal:10}}><Text style={{color:"#FF8A45",fontWeight:"900"}}>{language==="bn"?"Withdraw":"WITHDRAW"}</Text></Pressable>
  </View>
  {error?<Text style={{color:"#FCA5A5"}}>{error}</Text>:null}
 </Screen>;
}
