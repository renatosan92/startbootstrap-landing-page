//+------------------------------------------------------------------+
//| Licencia de AlgoTEP con el servidor clave.tradingenpaz.com.       |
//| El EA activa la cuenta, renueva cada 12 minutos y solo abre        |
//| operaciones nuevas con un permiso TEP1 firmado (RSA-SHA256) que    |
//| sea de esta cuenta, de esta terminal y no haya vencido.            |
//| Sin permiso, AlgoTEP sigue gestionando las operaciones abiertas.   |
//|                                                                    |
//| Usa de AlgoTEP.mq5: g_en_tester y tf_e.                            |
//| Ofrece: g_license_valid, g_license_status, LicenseValidate(),      |
//| ConnectionAllowed() y SendSessionClose(reason).                    |
//+------------------------------------------------------------------+
#include "AlgoTEP_ClavePublica.mqh"   // TEP_MODULO_HEX; lo genera "npm run clave-ea" en tep-licencias

#define TEP_VERSION_EA  "1.06"
#define TEP_SERVIDOR    "https://clave.tradingenpaz.com"
#define TEP_LIMBS       64            // RSA-2048 en palabras de 32 bits
#define TEP_INTERVALO   720           // segundos entre renovaciones
#define TEP_VALIDEZ_MAX 3600          // el permiso nunca vale más de una hora
#define TEP_GRAFICO_VIVO 180          // un gráfico que no avisó en 3 minutos ya no cuenta como abierto

bool   g_license_valid=false;
string g_license_status="PENDIENTE";

string   g_connection_scope="",g_connection_member="",g_connection_file="";
string   g_connection_fingerprint="";
string   g_tep_firma_vista="";        // firma del último permiso verificado en este gráfico
ulong    g_tep_vence_tick=0;          // GetTickCount64() en que vence ese permiso

//------------------------------------------------------------------
// RSA-2048 con e=65537: verificación PKCS#1 v1.5 de una firma SHA-256.
// Números en palabras de 32 bits, de la menos a la más significativa.
// Multiplicación de Montgomery (CIOS).
//------------------------------------------------------------------
// <TEP-RSA>
int TepHexDigito(const ushort c)
  {
   if(c>='0'&&c<='9')return c-'0';
   if(c>='a'&&c<='f')return c-'a'+10;
   if(c>='A'&&c<='F')return c-'A'+10;
   return -1;
  }

bool TepHexALimbs(const string hex,uint &n[])
  {
   if(StringLen(hex)!=TEP_LIMBS*8)return false;
   for(int i=0;i<TEP_LIMBS;i++)
     {
      uint w=0;
      int inicio=(TEP_LIMBS-1-i)*8;
      for(int k=0;k<8;k++)
        {
         int d=TepHexDigito(StringGetCharacter(hex,inicio+k));
         if(d<0)return false;
         w=(w<<4)|(uint)d;
        }
      n[i]=w;
     }
   return true;
  }

void TepBytesALimbs(const uchar &b[],uint &n[])
  {
   for(int i=0;i<TEP_LIMBS;i++)
     {
      int p=(TEP_LIMBS-1-i)*4;
      n[i]=((uint)b[p]<<24)|((uint)b[p+1]<<16)|((uint)b[p+2]<<8)|(uint)b[p+3];
     }
  }

int TepCompara(const uint &a[],const uint &b[])
  {
   for(int i=TEP_LIMBS-1;i>=0;i--)
     {
      if(a[i]>b[i])return 1;
      if(a[i]<b[i])return -1;
     }
   return 0;
  }

void TepResta(uint &a[],const uint &b[])
  {
   ulong prestamo=0;
   for(int i=0;i<TEP_LIMBS;i++)
     {
      ulong d=(ulong)a[i]-(ulong)b[i]-prestamo;
      a[i]=(uint)(d&0xFFFFFFFF);
      prestamo=(d>>63);
     }
  }

void TepMontMul(const uint &a[],const uint &b[],const uint &n[],const uint ninv,uint &r[])
  {
   uint t[TEP_LIMBS+2];
   ArrayInitialize(t,0);
   for(int i=0;i<TEP_LIMBS;i++)
     {
      ulong c=0,s=0;
      for(int j=0;j<TEP_LIMBS;j++)
        {
         s=(ulong)t[j]+(ulong)a[j]*(ulong)b[i]+c;
         t[j]=(uint)(s&0xFFFFFFFF);
         c=s>>32;
        }
      s=(ulong)t[TEP_LIMBS]+c;
      t[TEP_LIMBS]=(uint)(s&0xFFFFFFFF);
      t[TEP_LIMBS+1]=(uint)(s>>32);
      uint m=(uint)(((ulong)t[0]*(ulong)ninv)&0xFFFFFFFF);
      s=(ulong)t[0]+(ulong)m*(ulong)n[0];
      c=s>>32;
      for(int j=1;j<TEP_LIMBS;j++)
        {
         s=(ulong)t[j]+(ulong)m*(ulong)n[j]+c;
         t[j-1]=(uint)(s&0xFFFFFFFF);
         c=s>>32;
        }
      s=(ulong)t[TEP_LIMBS]+c;
      t[TEP_LIMBS-1]=(uint)(s&0xFFFFFFFF);
      t[TEP_LIMBS]=t[TEP_LIMBS+1]+(uint)(s>>32);
     }
   for(int i=0;i<TEP_LIMBS;i++)r[i]=t[i];
   if(t[TEP_LIMBS]!=0||TepCompara(r,n)>=0)TepResta(r,n);
  }

// -n^-1 mod 2^32 (n impar), por Newton.
uint TepInversoNegado(const uint n0)
  {
   uint x=n0;
   for(int i=0;i<5;i++)
     {
      ulong y=((ulong)n0*(ulong)x)&0xFFFFFFFF;
      ulong z=(0x100000002-y)&0xFFFFFFFF;   // 2-y mod 2^32
      x=(uint)(((ulong)x*z)&0xFFFFFFFF);
     }
   return (uint)(~x+1);
  }

// R^2 mod n con R=2^2048, duplicando 4096 veces desde 1.
void TepR2(const uint &n[],uint &r2[])
  {
   ArrayInitialize(r2,0);
   r2[0]=1;
   for(int k=0;k<TEP_LIMBS*64;k++)
     {
      uint acarreo=0;
      for(int i=0;i<TEP_LIMBS;i++)
        {
         uint alto=r2[i]>>31;
         r2[i]=(r2[i]<<1)|acarreo;
         acarreo=alto;
        }
      if(acarreo!=0||TepCompara(r2,n)>=0)TepResta(r2,n);
     }
  }

// true si firma (256 bytes) es la firma RSA-SHA256 de hash (32 bytes) con el módulo n.
bool TepRsaVerifica(const uchar &firma[],const uchar &hash[],const uint &n[])
  {
   if(ArraySize(firma)!=TEP_LIMBS*4||ArraySize(hash)!=32||(n[0]&1)==0||(n[TEP_LIMBS-1]>>31)==0)return false;
   uint s[TEP_LIMBS],r2[TEP_LIMBS],sm[TEP_LIMBS],acc[TEP_LIMBS],tmp[TEP_LIMBS],uno[TEP_LIMBS],res[TEP_LIMBS],esperado[TEP_LIMBS];
   TepBytesALimbs(firma,s);
   if(TepCompara(s,n)>=0)return false;
   uint ninv=TepInversoNegado(n[0]);
   TepR2(n,r2);
   TepMontMul(s,r2,n,ninv,sm);
   for(int i=0;i<TEP_LIMBS;i++)acc[i]=sm[i];
   for(int k=0;k<16;k++)
     {
      TepMontMul(acc,acc,n,ninv,tmp);
      for(int i=0;i<TEP_LIMBS;i++)acc[i]=tmp[i];
     }
   TepMontMul(acc,sm,n,ninv,tmp);
   ArrayInitialize(uno,0);
   uno[0]=1;
   TepMontMul(tmp,uno,n,ninv,res);

   // EMSA-PKCS1-v1_5: 00 01 FF..FF 00 DigestInfo(SHA-256) hash
   uchar info[19]={0x30,0x31,0x30,0x0d,0x06,0x09,0x60,0x86,0x48,0x01,0x65,0x03,0x04,0x02,0x01,0x05,0x00,0x04,0x20};
   uchar em[TEP_LIMBS*4];
   int largo=TEP_LIMBS*4;
   int relleno=largo-3-19-32;
   em[0]=0x00;
   em[1]=0x01;
   for(int i=0;i<relleno;i++)em[2+i]=0xFF;
   em[2+relleno]=0x00;
   for(int i=0;i<19;i++)em[3+relleno+i]=info[i];
   for(int i=0;i<32;i++)em[largo-32+i]=hash[i];
   TepBytesALimbs(em,esperado);
   return TepCompara(res,esperado)==0;
  }
// </TEP-RSA>

void TepUtf8(const string texto,uchar &bytes[])
  {
   StringToCharArray(texto,bytes,0,WHOLE_ARRAY,CP_UTF8);
   if(ArraySize(bytes)>0)ArrayResize(bytes,ArraySize(bytes)-1);   // sin el 0 final
  }

string TepJsonEscapar(string v)
  {
   StringReplace(v,"\\","\\\\");
   StringReplace(v,"\"","\\\"");
   StringReplace(v,"\r","\\r");
   StringReplace(v,"\n","\\n");
   StringReplace(v,"\t","\\t");
   return v;
  }

// Valor de un campo de primer nivel de la respuesta del servidor (texto, número o booleano).
string TepCampoJson(const string json,const string campo)
  {
   int p=StringFind(json,"\""+campo+"\"");
   if(p<0)return "";
   p=StringFind(json,":",p+StringLen(campo)+2);
   if(p<0)return "";
   int largo=StringLen(json);
   p++;
   while(p<largo&&StringGetCharacter(json,p)<=' ')p++;
   if(p>=largo)return "";
   if(StringGetCharacter(json,p)!='"')
     {
      int fin=p;
      while(fin<largo)
        {
         ushort c=StringGetCharacter(json,fin);
         if(c==','||c=='}'||c<=' ')break;
         fin++;
        }
      return StringSubstr(json,p,fin-p);
     }
   string out="";
   for(int i=p+1;i<largo;i++)
     {
      ushort c=StringGetCharacter(json,i);
      if(c=='"')return out;
      if(c!='\\'){out+=ShortToString(c);continue;}
      if(++i>=largo)break;
      ushort e=StringGetCharacter(json,i);
      if(e=='n')out+="\n";
      else if(e=='r')out+="\r";
      else if(e=='t')out+="\t";
      else if(e=='b')out+=ShortToString(8);
      else if(e=='f')out+=ShortToString(12);
      else if(e=='u'&&i+4<largo)
        {
         int code=0;
         for(int k=1;k<=4;k++)code=code*16+MathMax(0,TepHexDigito(StringGetCharacter(json,i+k)));
         out+=ShortToString((ushort)code);
         i+=4;
        }
      else out+=ShortToString(e);   // \" \\ \/
     }
   return "";
  }

// Igual que el servidor: recorta, corta al largo máximo y cambia | y saltos de línea por espacios.
string TepLimpiar(string v,const int maximo)
  {
   StringTrimLeft(v);
   StringTrimRight(v);
   v=StringSubstr(v,0,maximo);
   StringReplace(v,"|"," ");
   StringReplace(v,"\r"," ");
   StringReplace(v,"\n"," ");
   return v;
  }

bool TepVersionMenor(const string a,const string b)
  {
   string pa[],pb[];
   int na=StringSplit(a,'.',pa),nb=StringSplit(b,'.',pb);
   for(int i=0;i<MathMax(na,nb);i++)
     {
      long x=i<na?StringToInteger(pa[i]):0;
      long y=i<nb?StringToInteger(pb[i]):0;
      if(x!=y)return x<y;
     }
   return false;
  }

//------------------------------------------------------------------
// Permiso firmado
// TEP1|alumno|login|servidor|huella|plan|emitido|validez|version_minima|mensaje
//------------------------------------------------------------------
// Verifica el permiso; si vale, deja en g_tep_vence_tick cuándo vence en este gráfico.
bool TepVerificarPermiso(const string permiso,const string firma_b64,string &motivo)
  {
   motivo="PERMISO NO VALIDO";
   static uint modulo[TEP_LIMBS];
   static bool modulo_listo=false;
   if(!modulo_listo)
     {
      if(!TepHexALimbs(TEP_MODULO_HEX,modulo)){motivo="CLAVE PUBLICA DEL EA MAL COPIADA";return false;}
      modulo_listo=true;
     }
   uchar texto_b64[],vacio[],firma[],datos[],hash[];
   TepUtf8(firma_b64,texto_b64);
   if(CryptDecode(CRYPT_BASE64,texto_b64,vacio,firma)!=TEP_LIMBS*4)return false;
   TepUtf8(permiso,datos);
   if(CryptEncode(CRYPT_HASH_SHA256,datos,vacio,hash)!=32)return false;
   if(!TepRsaVerifica(firma,hash,modulo)){motivo="FIRMA DEL PERMISO NO VALIDA";return false;}

   string c[];
   if(StringSplit(permiso,'|',c)!=10||c[0]!="TEP1")return false;
   if(c[2]!=IntegerToString((long)AccountInfoInteger(ACCOUNT_LOGIN))||
      c[3]!=TepLimpiar(AccountInfoString(ACCOUNT_SERVER),80)||
      c[4]!=TepLimpiar(g_connection_fingerprint,100))
     {motivo="PERMISO DE OTRA CUENTA O TERMINAL";return false;}
   if(TepVersionMenor(TEP_VERSION_EA,c[8])){motivo="ACTUALIZA ALGOTEP A "+c[8]+" DESDE TU PANEL";return false;}

   long emitido=StringToInteger(c[6]);
   long validez=MathMin(StringToInteger(c[7]),(long)TEP_VALIDEZ_MAX);
   long resta=MathMin(emitido+validez-(long)TimeGMT(),validez);
   if(validez<=0||resta<=0){motivo="PERMISO VENCIDO (REVISA LA HORA DEL PC)";return false;}
   g_tep_vence_tick=GetTickCount64()+(ulong)resta*1000;
   motivo="ACTIVA - "+c[9];
   return true;
  }

//------------------------------------------------------------------
// Estado compartido entre los gráficos de esta terminal y cuenta.
// Archivo TEP\<hash>.dat: sesión, token, permiso, firma y último estado.
// Sin FILE_SHARE: solo un gráfico a la vez habla con el servidor.
// Cada gráfico verifica la firma por su cuenta; las variables globales
// solo reparten el horario de llamadas, no autorizan nada.
//------------------------------------------------------------------
struct TepEstado { string sesion; string token; string permiso; string firma; string estado; };

double TepReloj(){return (double)GetTickCount64()/1000.0;}
void   TepGlobal(const string nombre,const double valor){GlobalVariableTemp(nombre);GlobalVariableSet(nombre,valor);}
double TepGlobalLeer(const string nombre){return GlobalVariableCheck(nombre)?GlobalVariableGet(nombre):0;}

string TepHashHex(const string v)
  {
   uchar datos[],vacio[],hash[];
   TepUtf8(v,datos);
   if(CryptEncode(CRYPT_HASH_SHA256,datos,vacio,hash)<=0)return "";
   string hex="";
   for(int i=0;i<ArraySize(hash);i++)hex+=StringFormat("%02x",hash[i]);
   return hex;
  }

bool ConnectionSetup()
  {
   if(g_en_tester||g_connection_scope!="")return true;
   // Misma huella que las versiones anteriores de AlgoTEP.
   string seed=TerminalInfoString(TERMINAL_DATA_PATH)+"|"+TerminalInfoString(TERMINAL_NAME)+"|"+TerminalInfoString(TERMINAL_COMPANY);
   long stable=146959810;
   for(int i=0;i<StringLen(seed);i++)stable=(stable*16777619+(long)StringGetCharacter(seed,i))%2000000000;
   g_connection_fingerprint="MT5-TERMINAL-ID-"+IntegerToString(stable);
   string hash=TepHashHex(LicenseKey+"|"+EmailRegistrado+"|ALGOTEP|"+g_connection_fingerprint+"|"+
      IntegerToString((long)AccountInfoInteger(ACCOUNT_LOGIN))+"|"+AccountInfoString(ACCOUNT_SERVER));
   if(StringLen(hash)!=64)return false;
   g_connection_scope="TEP_"+StringSubstr(hash,0,24);
   g_connection_member=g_connection_scope+"_m_"+IntegerToString((long)ChartID());
   g_connection_file="TEP\\"+hash+".dat";
   return true;
  }

void TepLeer(const int h,TepEstado &e)
  {
   FileSeek(h,0,SEEK_SET);
   e.sesion=FileIsEnding(h)?"":FileReadString(h);
   e.token=FileIsEnding(h)?"":FileReadString(h);
   e.permiso=FileIsEnding(h)?"":FileReadString(h);
   e.firma=FileIsEnding(h)?"":FileReadString(h);
   e.estado=FileIsEnding(h)?"":FileReadString(h);
  }

void TepEscribir(const int h,const TepEstado &e)
  {
   FileSeek(h,0,SEEK_SET);
   FileWriteString(h,e.sesion+"\r\n"+e.token+"\r\n"+e.permiso+"\r\n"+e.firma+"\r\n"+e.estado+"\r\n");
   FileFlush(h);
  }

// Aplica en este gráfico el permiso guardado. Solo vuelve a verificar la firma si cambió.
void TepAplicar(const TepEstado &e)
  {
   if(e.permiso==""||e.firma=="")
     {
      g_tep_firma_vista="";
      g_tep_vence_tick=0;
      g_license_status=e.estado!=""?e.estado:"SIN AUTORIZACION - SOLO GESTION";
      return;
     }
   if(e.firma==g_tep_firma_vista)return;
   string motivo="";
   g_tep_vence_tick=0;
   g_tep_firma_vista=TepVerificarPermiso(e.permiso,e.firma,motivo)?e.firma:"";
   g_license_status=motivo;
  }

bool ConnectionAllowed()
  {
   if(g_en_tester)return true;
   g_license_valid=g_tep_firma_vista!=""&&GetTickCount64()<g_tep_vence_tick;
   if(!g_license_valid&&g_tep_firma_vista!="")
     {g_tep_firma_vista="";g_license_status="PERMISO VENCIDO - SOLO GESTION";}
   return g_license_valid;
  }

int TepPost(const string ruta,const string cuerpo,string &respuesta,int &error)
  {
   char datos[],resultado[];
   string cabeceras="";
   StringToCharArray(cuerpo,datos,0,WHOLE_ARRAY,CP_UTF8);
   if(ArraySize(datos)>0)ArrayResize(datos,ArraySize(datos)-1);
   ResetLastError();
   int http=WebRequest("POST",TEP_SERVIDOR+ruta,"Content-Type: application/json\r\nAccept: application/json\r\n",8000,datos,resultado,cabeceras);
   error=GetLastError();
   respuesta=CharArrayToString(resultado,0,WHOLE_ARRAY,CP_UTF8);
   return http;
  }

string TepCuerpoActivar()
  {
   string tipo=(AccountInfoInteger(ACCOUNT_TRADE_MODE)==ACCOUNT_TRADE_MODE_DEMO)?"demo":"real";
   return "{\"correo\":\""+TepJsonEscapar(EmailRegistrado)+"\",\"clave\":\""+TepJsonEscapar(LicenseKey)+"\","+
      "\"login\":\""+IntegerToString((long)AccountInfoInteger(ACCOUNT_LOGIN))+"\","+
      "\"servidor\":\""+TepJsonEscapar(AccountInfoString(ACCOUNT_SERVER))+"\","+
      "\"broker\":\""+TepJsonEscapar(AccountInfoString(ACCOUNT_COMPANY))+"\","+
      "\"tipo\":\""+tipo+"\",\"huella\":\""+TepJsonEscapar(g_connection_fingerprint)+"\","+
      "\"version\":\""+TEP_VERSION_EA+"\"}";
  }

string TepCuerpoSesion(const TepEstado &e)
  {return "{\"sesion\":\""+TepJsonEscapar(e.sesion)+"\",\"token\":\""+TepJsonEscapar(e.token)+"\"}";}

void TepOlvidarPermiso(TepEstado &e,const string estado)
  {
   e.sesion="";e.token="";e.permiso="";e.firma="";e.estado=estado;
  }

bool LicenseValidate()
  {
   if(g_en_tester){g_license_valid=true;g_license_status="TESTER - SIN LICENCIA";return true;}
   if(!ConnectionSetup())return false;
   static bool primera=true;
   // Volver a poner AlgoTEP en el gráfico recupera una cuenta que se abrió en otra terminal.
   if(primera){GlobalVariableDel(g_connection_scope+"_released");primera=false;}
   double reloj=TepReloj();
   TepGlobal(g_connection_member,reloj);

   int h=FileOpen(g_connection_file,FILE_READ|FILE_WRITE|FILE_TXT|FILE_UNICODE);
   if(h==INVALID_HANDLE)return ConnectionAllowed();   // otro gráfico está hablando con el servidor
   TepEstado e;
   TepLeer(h,e);
   // Un MT5 recién abierto siempre pide permiso nuevo.
   if(!GlobalVariableCheck(g_connection_scope+"_boot"))
     {
      TepGlobal(g_connection_scope+"_boot",1);
      TepGlobal(g_connection_scope+"_next",0);
      TepOlvidarPermiso(e,"");
      TepEscribir(h,e);
     }
   TepAplicar(e);

   if(GlobalVariableCheck(g_connection_scope+"_released")||reloj<TepGlobalLeer(g_connection_scope+"_next"))
     {FileClose(h);return ConnectionAllowed();}
   TepGlobal(g_connection_scope+"_next",reloj+TEP_INTERVALO);

   if(StringLen(LicenseKey)<12||StringLen(EmailRegistrado)<5)
     {
      TepOlvidarPermiso(e,"FALTA LA CLAVE O EL CORREO EN LOS AJUSTES DE ALGOTEP");
      TepEscribir(h,e);TepAplicar(e);FileClose(h);
      return ConnectionAllowed();
     }

   bool renovando=StringLen(e.sesion)>0&&StringLen(e.token)>=32;
   string resp="";
   int err=0;
   int http=renovando?TepPost("/v1/renovar",TepCuerpoSesion(e),resp,err):TepPost("/v1/activar",TepCuerpoActivar(),resp,err);
   string codigo=TepCampoJson(resp,"codigo");
   string mensaje=TepCampoJson(resp,"mensaje");

   if(http==200&&TepCampoJson(resp,"ok")=="true")
     {
      TepEstado nuevo;
      nuevo=e;
      if(!renovando){nuevo.sesion=TepCampoJson(resp,"sesion");nuevo.token=TepCampoJson(resp,"token");}
      nuevo.permiso=TepCampoJson(resp,"permiso");
      nuevo.firma=TepCampoJson(resp,"firma");
      string motivo="";
      if(TepVerificarPermiso(nuevo.permiso,nuevo.firma,motivo))
        {
         nuevo.estado=motivo;
         TepEscribir(h,nuevo);
         TepGlobal(g_connection_scope+"_failures",0);
         // Reparte las renovaciones de varias terminales en +-60 s.
         int desfase=(int)((GetTickCount64()+(ulong)ChartID())%121)-60;
         TepGlobal(g_connection_scope+"_next",reloj+TEP_INTERVALO+desfase);
         if(!renovando)Print("AlgoTEP: licencia activa. ",mensaje!=""?mensaje:motivo);
        }
      else
        {
         TepOlvidarPermiso(nuevo,motivo);
         TepEscribir(h,nuevo);
         Print("AlgoTEP: el servidor respondio, pero el permiso no paso la verificacion (",motivo,"). Sin nuevas entradas.");
        }
      TepAplicar(nuevo);
     }
   else if(http>=400&&http<500&&http!=429&&codigo!="")
     {
      if(codigo=="VENCIDA")
        {
         // La sesión caducó (por ejemplo, el PC estuvo sin conexión): se activa de nuevo enseguida.
         TepOlvidarPermiso(e,"RECONECTANDO");
         TepGlobal(g_connection_scope+"_next",0);
        }
      else
        {
         TepOlvidarPermiso(e,codigo+": "+mensaje);
         // Cuenta abierta en otra terminal o liberada desde el panel: no se recupera sola.
         if(codigo=="SESION"||codigo=="LIBERADA")TepGlobal(g_connection_scope+"_released",1);
         Print("AlgoTEP: ",mensaje," Sin nuevas entradas; las operaciones abiertas se siguen gestionando.");
        }
      TepEscribir(h,e);
      TepAplicar(e);
     }
   else
     {
      // Sin respuesta útil: el permiso que haya sigue valiendo hasta que venza; se reintenta con espera creciente.
      double fallos=MathMin(TepGlobalLeer(g_connection_scope+"_failures")+1,5);
      TepGlobal(g_connection_scope+"_failures",fallos);
      TepGlobal(g_connection_scope+"_next",reloj+MathMin(60*MathPow(2,fallos-1),TEP_INTERVALO)+(double)(GetTickCount64()%31));
      string aviso=(http==-1&&err==4014)?"PERMITE WEBREQUEST PARA "+TEP_SERVIDOR:"SIN CONEXION CON EL SERVIDOR (HTTP "+IntegerToString(http)+")";
      if(!ConnectionAllowed())g_license_status=aviso;
      Print("AlgoTEP: ",aviso,".");
     }
   FileClose(h);
   return ConnectionAllowed();
  }

void SendSessionClose(const int reason)
  {
   if(g_en_tester||g_connection_scope=="")return;
   GlobalVariableDel(g_connection_member);
   if(reason==REASON_ACCOUNT){g_tep_firma_vista="";g_tep_vence_tick=0;TepGlobal(g_connection_scope+"_next",0);}
   // Al cambiar parámetros o recompilar, AlgoTEP se reinicia enseguida: la sesión se conserva.
   if(reason!=REASON_REMOVE&&reason!=REASON_CHARTCLOSE&&reason!=REASON_PROGRAM&&reason!=REASON_CLOSE&&reason!=REASON_TEMPLATE)return;
   string prefijo=g_connection_scope+"_m_";
   for(int i=GlobalVariablesTotal()-1;i>=0;i--)
     {
      string nombre=GlobalVariableName(i);
      if(StringFind(nombre,prefijo)==0&&TepReloj()-GlobalVariableGet(nombre)<TEP_GRAFICO_VIVO)return;   // otro gráfico sigue usando la licencia
     }
   int h=FileOpen(g_connection_file,FILE_READ|FILE_WRITE|FILE_TXT|FILE_UNICODE);
   if(h==INVALID_HANDLE)return;
   TepEstado e;
   TepLeer(h,e);
   string resp="";
   int err=0;
   if(StringLen(e.sesion)>0&&StringLen(e.token)>=32)TepPost("/v1/liberar",TepCuerpoSesion(e),resp,err);
   TepOlvidarPermiso(e,"");
   TepEscribir(h,e);
   FileClose(h);
   TepGlobal(g_connection_scope+"_next",0);
  }
